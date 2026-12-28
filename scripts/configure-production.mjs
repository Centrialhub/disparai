import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  PROJECT_REF,
  adminTokenFromEnvironment,
} from "./provision-supabase.mjs";

export const PRODUCTION_ORIGIN = "https://disparai-iota.vercel.app";
export async function configureProduction({
  apply = false,
  token,
  publicKey,
  fetchImpl = fetch,
} = {}) {
  if (!apply)
    return { mode: "plan", project: PROJECT_REF, origin: PRODUCTION_ORIGIN };
  if (!token || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(publicKey ?? ""))
    throw new Error(
      "Faltam configurações administrativas ou públicas válidas.",
    );
  const api = `https://api.supabase.com/v1/projects/${PROJECT_REF}`;
  async function request(path, method = "GET", body) {
    const multipart = body instanceof FormData;
    const response = await fetchImpl(api + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(multipart ? {} : { "Content-Type": "application/json" }),
      },
      body: body ? (multipart ? body : JSON.stringify(body)) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok)
      throw new Error(
        `Configuração: HTTP ${response.status} em ${path}. Consulte o estado antes de repetir.`,
      );
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }
  const project = await request("");
  if (
    (project.ref ?? project.id) !== PROJECT_REF ||
    String(project.name).toLowerCase() !== "disparai" ||
    project.status !== "ACTIVE_HEALTHY"
  )
    throw new Error("O destino não é o projeto DISPARAI autorizado.");
  // Validate that this public key belongs to this project's Auth service first.
  const settings = await fetchImpl(
    `https://${PROJECT_REF}.supabase.co/auth/v1/settings`,
    {
      headers: { apikey: publicKey },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!settings.ok)
    throw new Error("A chave pública não foi aceita pelo projeto DISPARAI.");
  const auth = await request("/config/auth");
  const redirects = new Set(
    String(auth.uri_allow_list ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  redirects.add(PRODUCTION_ORIGIN);
  redirects.add(PRODUCTION_ORIGIN + "/recuperar-senha");
  const origins = new Set([
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    PRODUCTION_ORIGIN,
  ]);
  if (auth.site_url) origins.add(new URL(auth.site_url).origin);
  for (const redirect of redirects) {
    try {
      const origin = new URL(redirect).origin;
      if (
        !origin.includes("*") &&
        (origin.startsWith("https://") ||
          origin.startsWith("http://localhost:") ||
          origin.startsWith("http://127.0.0.1:"))
      )
        origins.add(origin);
    } catch {
      /* Keep non-URL redirect patterns unchanged in Auth only. */
    }
  }
  await request("/config/auth", "PATCH", {
    site_url: PRODUCTION_ORIGIN,
    uri_allow_list: [...redirects].join(","),
  });
  // Upsert only these names; never rotate the existing credential encryption key.
  await request("/secrets", "POST", [
    { name: "ALLOWED_ORIGINS", value: [...origins].join(",") },
    { name: "PUBLIC_BROWSER_KEY", value: publicKey },
  ]);
  const source = readFileSync(
    new URL("../supabase/functions/public-config/index.ts", import.meta.url),
    "utf8",
  ).replace(
    "if (import.meta.main) Deno.serve(handler);",
    "Deno.serve(handler);",
  );
  const form = new FormData();
  form.append(
    "metadata",
    JSON.stringify({
      name: "public-config",
      entrypoint_path: "index.ts",
      verify_jwt: false,
    }),
  );
  form.append(
    "file",
    new Blob([source], { type: "application/typescript" }),
    "index.ts",
  );
  const deployed = await request(
    "/functions/deploy?slug=public-config",
    "POST",
    form,
  );
  if (deployed?.status !== "ACTIVE" || deployed?.slug !== "public-config")
    throw new Error("Publicação não confirmada.");
  const saved = await request("/config/auth");
  if (
    saved.site_url !== PRODUCTION_ORIGIN ||
    !saved.uri_allow_list.includes(PRODUCTION_ORIGIN + "/recuperar-senha")
  )
    throw new Error("URLs de autenticação não confirmadas.");
  return {
    project: PROJECT_REF,
    origin: PRODUCTION_ORIGIN,
    authConfigured: true,
    publicConfig: deployed.status,
    privateCredentialsDisclosed: false,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = process.argv.slice(2);
    if (args.some((a) => !["--plan", "--apply"].includes(a)))
      throw new Error("Use --plan ou --apply.");
    console.log(
      JSON.stringify(
        await configureProduction({
          apply: args.includes("--apply"),
          token: adminTokenFromEnvironment(process.env),
          publicKey: process.env.VITE_SUPABASE_ANON_KEY,
        }),
      ),
    );
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Configuração não confirmada.",
    );
    process.exitCode = 1;
  }
}
