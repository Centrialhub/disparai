import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import {
  PROJECT_REF,
  adminTokenFromEnvironment,
} from "./provision-supabase.mjs";
const token = adminTokenFromEnvironment(process.env);
if (!token) throw new Error("Credencial privada ausente.");
const api = `https://api.supabase.com/v1/projects/${PROJECT_REF}`;
async function req(path, options = {}) {
  const response = await fetch(api + path, {
    ...options,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    redirect: "error",
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok)
    throw new Error(`Verificação administrativa HTTP ${response.status}.`);
  return response.json();
}
const query = (sql, readOnly = true) =>
  req("/database/query", {
    method: "POST",
    body: JSON.stringify({ query: sql, read_only: readOnly }),
  });
const project = await req("");
if (
  (project.ref ?? project.id) !== PROJECT_REF ||
  project.name.toLowerCase() !== "disparai"
)
  throw new Error("Destino inválido.");
const metadata = await query(
  "select (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r')::int tables,(select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity)::int protected,(select count(*) from supabase_migrations.schema_migrations)::int migrations,has_table_privilege('authenticated','net.http_request_queue','select') net_queue_exposed,has_table_privilege('authenticated','vault.decrypted_secrets','select') vault_exposed",
);
if (
  metadata[0].tables !== 33 ||
  metadata[0].protected !== 33 ||
  metadata[0].migrations < 24
)
  throw new Error("Schema operacional incompleto.");
if (metadata[0].vault_exposed)
  throw new Error("Privilégios internos precisam ser corrigidos.");
const functions = await req("/functions");
const scheduler = await query(
  "select jobname,active,schedule,command not like '%net.http_post%' and command like '%private.invoke_worker%' as private_http_transport from cron.job where jobname='disparai-worker'",
);
if (!scheduler[0]?.private_http_transport)
  throw new Error("O agendador ainda usa a fila HTTP gerenciada.");
// SQL fixtures are transactional and rolled back, including auth users and all test messages.
await query(
  readFileSync(
    new URL("../supabase/tests/operations.sql", import.meta.url),
    "utf8",
  ),
  false,
);
const healthToken = await query(
  "select decrypted_secret from vault.decrypted_secrets where name='disparai_worker_token'",
  false,
);
const health = await fetch(
  `https://${PROJECT_REF}.supabase.co/functions/v1/worker`,
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${healthToken[0].decrypted_secret}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ mode: "health" }),
    redirect: "error",
    signal: AbortSignal.timeout(30000),
  },
);
const worker = await health.json();
if (health.status !== 200 || !worker.healthy || worker.outbound_enabled)
  throw new Error(
    "Worker não confirmou o estado bloqueado; não foi solicitado processamento.",
  );
const probes = [];
for (const name of ["operations", "worker"]) {
  const response = await fetch(
    `https://${PROJECT_REF}.supabase.co/functions/v1/${name}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "readiness",
        organization_id: "11111111-1111-4111-8111-111111111111",
      }),
      redirect: "error",
    },
  );
  probes.push({ name, status: response.status });
  await response.body?.cancel();
  if (response.status !== 401)
    throw new Error("Uma função não rejeitou acesso anônimo.");
}
const result = {
  project: PROJECT_REF,
  metadata: metadata[0],
  functions: functions.map((f) => ({
    name: f.slug,
    status: f.status,
    version: f.version,
  })),
  scheduler,
  worker,
  anonymousAccess: probes,
  transactionalOperationsPassed: true,
  realMessagesSent: 0,
};
mkdirSync("test-results", { recursive: true });
writeFileSync(
  "test-results/remote-operations.json",
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result));
