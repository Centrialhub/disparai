import { pathToFileURL } from "node:url";
import {
  PROJECT_REF,
  adminTokenFromEnvironment,
} from "./provision-supabase.mjs";
import { gatewayDeploymentSource } from "./configure-supabase-backend.mjs";
import { operationalSource } from "./deploy-operations.mjs";
export const EVOLUTION_ORIGIN =
  "https://whatsapppro-evolution-api.5mkeje.easypanel.host";
export async function configureEvolution({
  apply = false,
  token,
  fetchImpl = fetch,
} = {}) {
  const settings = [
    { name: "EVOLUTION_ALLOWED_ORIGIN", value: EVOLUTION_ORIGIN },
    { name: "EVOLUTION_EXPECTED_VERSION", value: "2.3.7" },
    { name: "EVOLUTION_READ_ONLY", value: "true" },
  ];
  if (!apply)
    return {
      mode: "plan",
      project: PROJECT_REF,
      settings,
      functions: ["gateway", "operations"],
      evolutionRequests: ["GET /"],
      altersInstances: false,
    };
  if (!token) throw new Error("Token administrativo privado ausente.");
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
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok)
      throw new Error(
        `Configuração Supabase HTTP ${response.status}. Verifique antes de repetir.`,
      );
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }
  const project = await request("");
  if (
    (project.ref ?? project.id) !== PROJECT_REF ||
    project.name?.toLowerCase() !== "disparai" ||
    project.status !== "ACTIVE_HEALTHY"
  )
    throw new Error("Projeto de destino não autorizado.");
  // Public, read-only version check. No Evolution API key is available to this script.
  const live = await fetchImpl(EVOLUTION_ORIGIN + "/", {
    method: "GET",
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!live.ok || (await live.json()).version !== "2.3.7")
    throw new Error("Versão Evolution instalada não confirmada como 2.3.7.");
  await request("/secrets", "POST", settings);
  const deployed = [];
  for (const name of ["gateway", "operations"]) {
    const form = new FormData();
    form.append(
      "metadata",
      JSON.stringify({ name, entrypoint_path: "index.ts", verify_jwt: false }),
    );
    form.append(
      "file",
      new Blob(
        [
          name === "gateway"
            ? gatewayDeploymentSource()
            : operationalSource(name),
        ],
        { type: "application/typescript" },
      ),
      "index.ts",
    );
    const result = await request(
      "/functions/deploy?slug=" + name,
      "POST",
      form,
    );
    if (result?.status !== "ACTIVE")
      throw new Error(`Publicação ${name} não confirmada.`);
    deployed.push({ name, status: result.status, version: result.version });
  }
  return {
    mode: "applied",
    project: PROJECT_REF,
    liveVersion: "2.3.7",
    readOnly: true,
    deployed,
    apiKeyRead: false,
    altersInstances: false,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    console.log(
      JSON.stringify(
        await configureEvolution({
          apply: process.argv.includes("--apply"),
          token: adminTokenFromEnvironment(process.env),
        }),
        null,
        2,
      ),
    );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
