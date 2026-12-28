import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  PROJECT_REF,
  adminTokenFromEnvironment,
} from "./provision-supabase.mjs";

export function gatewayDeploymentSource() {
  const shared = ["security", "evolution"]
    .map((name) =>
      readFileSync(
        new URL(`../supabase/functions/_shared/${name}.ts`, import.meta.url),
        "utf8",
      ),
    )
    .join("\n");
  const entry = readFileSync(
    new URL("../supabase/functions/gateway/index.ts", import.meta.url),
    "utf8",
  )
    .replace(
      /import\s*\{[^}]+\}\s*from\s*["']\.\.\/_shared\/(?:security|evolution)\.ts["'];?\s*/gs,
      "",
    )
    .replace(
      /if\s*\(import\.meta\.main\)\s*Deno\.serve\(handler\);/,
      "Deno.serve(handler);",
    );
  return shared + "\n" + entry;
}

export async function configureSupabaseBackend({
  apply = false,
  token,
  fetchImpl = globalThis.fetch,
} = {}) {
  if (!apply)
    return {
      project: PROJECT_REF,
      mode: "plan",
      function: "gateway",
      changes: [
        "encryption key if absent",
        "allowed origins if absent",
        "minimum password length and reset redirect",
        "new gateway function",
      ],
    };
  if (!token?.trim())
    throw new Error("Falta credencial administrativa privada do Supabase.");
  const api = `https://api.supabase.com/v1/projects/${PROJECT_REF}`;
  async function request(
    path,
    { method = "GET", body, mutation = false } = {},
  ) {
    const multipart = body instanceof FormData;
    let response;
    try {
      response = await fetchImpl(api + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(multipart ? {} : { "Content-Type": "application/json" }),
        },
        body: body ? (multipart ? body : JSON.stringify(body)) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(60000),
      });
    } catch {
      throw new Error(
        mutation
          ? "Operacao remota nao confirmada. Nao repita sem consultar o estado do projeto."
          : "Falha de leitura da API administrativa.",
      );
    }
    if (!response.ok)
      throw new Error(
        `Backend: HTTP ${response.status} em ${path}. ${mutation ? "Confira o estado remoto antes de repetir." : "Verifique as permissoes."}`,
      );
    const text = await response.text();
    if (!text.trim()) return null;
    try {
      return JSON.parse(text);
    } catch {
      throw new Error(
        "Resposta administrativa inesperada; confira o estado remoto.",
      );
    }
  }
  const project = await request("");
  if (
    (project.ref ?? project.id) !== PROJECT_REF ||
    String(project.name).toLowerCase() !== "disparai" ||
    project.status !== "ACTIVE_HEALTHY"
  )
    throw new Error(
      "O destino nao e o projeto DISPARAI pronto e autorizado. Nenhuma alteracao foi feita.",
    );
  const functions = await request("/functions");
  if (!Array.isArray(functions))
    throw new Error("Nao foi possivel verificar as funcoes existentes.");
  if (functions.some((f) => f.slug === "gateway"))
    throw new Error(
      "A funcao gateway ja existe. Nao sera sobrescrita automaticamente.",
    );
  const secrets = await request("/secrets");
  if (!Array.isArray(secrets))
    throw new Error("Nao foi possivel verificar os nomes dos segredos.");
  const auth = await request("/config/auth");
  const secretNames = new Set(secrets.map((s) => s.name));
  const origins = new Set(["http://localhost:3000", "http://127.0.0.1:3000"]);
  if (auth.site_url) {
    const origin = new URL(auth.site_url).origin;
    if (!origin.includes("*")) origins.add(origin);
  }
  const additions = [];
  if (!secretNames.has("CREDENTIAL_ENCRYPTION_KEY"))
    additions.push({
      name: "CREDENTIAL_ENCRYPTION_KEY",
      value: randomBytes(32).toString("base64"),
    });
  if (!secretNames.has("ALLOWED_ORIGINS"))
    additions.push({ name: "ALLOWED_ORIGINS", value: [...origins].join(",") });
  if (additions.length)
    await request("/secrets", {
      method: "POST",
      body: additions,
      mutation: true,
    });

  const redirects = new Set(
    String(auth.uri_allow_list ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  redirects.add("http://localhost:3000/recuperar-senha");
  redirects.add("http://127.0.0.1:3000/recuperar-senha");
  const minimum = Math.max(Number(auth.password_min_length) || 6, 10);
  if (
    minimum !== auth.password_min_length ||
    [...redirects].join(",") !== (auth.uri_allow_list ?? "")
  )
    await request("/config/auth", {
      method: "PATCH",
      body: {
        password_min_length: minimum,
        uri_allow_list: [...redirects].join(","),
      },
      mutation: true,
    });

  const form = new FormData();
  form.append(
    "metadata",
    JSON.stringify({
      name: "gateway",
      entrypoint_path: "index.ts",
      verify_jwt: false,
    }),
  );
  form.append(
    "file",
    new Blob([gatewayDeploymentSource()], { type: "application/typescript" }),
    "index.ts",
  );
  const deployed = await request("/functions/deploy?slug=gateway", {
    method: "POST",
    body: form,
    mutation: true,
  });
  if (deployed?.slug !== "gateway" || deployed?.status !== "ACTIVE")
    throw new Error(
      "A API nao confirmou a publicacao ativa do gateway; verifique o estado antes de repetir.",
    );

  for (const authorization of [
    undefined,
    "Bearer invalid-session-for-readiness-test",
  ]) {
    const response = await fetchImpl(
      `https://${PROJECT_REF}.supabase.co/functions/v1/gateway`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(authorization ? { Authorization: authorization } : {}),
        },
        body: "{}",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      },
    );
    const data = await response.json();
    const expected = authorization
      ? "Sessão inválida."
      : "Autenticação necessária.";
    if (response.status !== 401 || data.error !== expected)
      throw new Error(
        "Gateway publicado, mas a verificacao de autenticacao nao passou. Investigue sem reenviar o deploy automaticamente.",
      );
  }
  return {
    project: PROJECT_REF,
    gateway: {
      slug: deployed.slug,
      version: deployed.version,
      status: deployed.status,
    },
    secretValuesDisclosed: false,
    minimumPasswordLength: minimum,
    rejectsUnauthenticated: true,
    rejectsInvalidSession: true,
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
        await configureSupabaseBackend({
          apply: args.includes("--apply"),
          token: adminTokenFromEnvironment(process.env),
        }),
      ),
    );
  } catch (error) {
    console.error(
      error instanceof Error ? error.message : "Backend nao confirmado.",
    );
    process.exitCode = 1;
  }
}
