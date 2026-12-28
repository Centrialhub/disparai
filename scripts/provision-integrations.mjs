import { pathToFileURL } from "node:url";
import {
  PROJECT_REF,
  adminTokenFromEnvironment,
} from "./provision-supabase.mjs";
export function integrationFromEnvironment(provider, env) {
  const required = (name) => {
    if (!env[name])
      throw new Error(`Configure ${name} no ambiente privado do backend.`);
    return env[name];
  };
  let config;
  if (provider === "evolution")
    config = {
      url: required("DISPARAI_EVOLUTION_URL"),
      api_key: required("DISPARAI_EVOLUTION_API_KEY"),
      instance_names: required("DISPARAI_EVOLUTION_INSTANCE_NAMES")
        .split(",")
        .map((n) => n.trim())
        .filter(Boolean),
    };
  else if (provider === "meta-number")
    config = {
      access_token: required("DISPARAI_META_ACCESS_TOKEN"),
      phone_number_id: required("DISPARAI_META_PHONE_NUMBER_ID"),
      waba_id: required("DISPARAI_META_WABA_ID"),
    };
  else if (provider === "meta-app")
    config = {
      app_secret: required("DISPARAI_META_APP_SECRET"),
      verify_token: required("DISPARAI_META_VERIFY_TOKEN"),
      graph_version: required("DISPARAI_META_GRAPH_VERSION"),
    };
  else if (provider === "openai")
    config = { api_key: required("DISPARAI_OPENAI_API_KEY") };
  else
    throw new Error(
      "Provedor não reconhecido. Use evolution, meta-number, meta-app ou openai.",
    );
  return { provider, config };
}
export async function provisionIntegration({
  apply = false,
  token,
  org,
  provider,
  environment = process.env,
  fetchImpl = fetch,
} = {}) {
  if (
    !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(
      org ?? "",
    )
  )
    throw new Error("Informe --organization com o ID exato da empresa.");
  if (!["evolution", "meta-number", "meta-app", "openai"].includes(provider))
    throw new Error("Informe --provider válido.");
  if (!apply)
    return {
      mode: "plan",
      project: PROJECT_REF,
      organization: org,
      provider,
      externalProviderRequests: 0,
      sends: 0,
    };
  if (!token) throw new Error("Token administrativo privado ausente.");
  const integration = integrationFromEnvironment(provider, environment);
  const base = `https://api.supabase.com/v1/projects/${PROJECT_REF}`;
  async function get(path) {
    const r = await fetchImpl(base + path, {
      headers: { Authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`Consulta administrativa HTTP ${r.status}.`);
    return r.json();
  }
  const project = await get("");
  if (
    (project.ref ?? project.id) !== PROJECT_REF ||
    project.name?.toLowerCase() !== "disparai" ||
    project.status !== "ACTIVE_HEALTHY"
  )
    throw new Error("Projeto de destino não autorizado.");
  // Dedicated server credential in private Vault, never a browser key or service role key.
  const response = await fetchImpl(base + "/database/query", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query:
        "select decrypted_secret from vault.decrypted_secrets where name='disparai_integration_admin_token'",
      read_only: false,
    }),
    redirect: "error",
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok)
    throw new Error(
      `Credencial administrativa indisponível (HTTP ${response.status}).`,
    );
  const rows = await response.json();
  const key = rows[0]?.decrypted_secret;
  if (typeof key !== "string" || !key)
    throw new Error("Credencial administrativa de integrações não instalada.");
  const r = await fetchImpl(
    `https://${PROJECT_REF}.supabase.co/functions/v1/integration-admin`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ organization_id: org, integration }),
      redirect: "error",
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!r.ok)
    throw new Error(
      `Credenciais não confirmadas (HTTP ${r.status}). Confira empresa, allowlist e configuração do backend.`,
    );
  const result = await r.json();
  if (result.stored !== true) throw new Error("Persistência não confirmada.");
  return {
    mode: "applied",
    organization: org,
    provider,
    stored: true,
    validated: false,
    externalProviderRequests: 0,
    sends: 0,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const args = process.argv.slice(2),
    value = (flag) => args[args.indexOf(flag) + 1];
  try {
    console.log(
      JSON.stringify(
        await provisionIntegration({
          apply: args.includes("--apply"),
          org: args.includes("--organization")
            ? value("--organization")
            : undefined,
          provider: args.includes("--provider")
            ? value("--provider")
            : undefined,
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
