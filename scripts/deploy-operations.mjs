import { readFileSync, readdirSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  PROJECT_REF,
  adminTokenFromEnvironment,
} from "./provision-supabase.mjs";
import { gatewayDeploymentSource } from "./configure-supabase-backend.mjs";
const root = new URL("../supabase/", import.meta.url);
export function operationalSource(name) {
  const files = [
    "functions/_shared/security.ts",
    "functions/_shared/runtime.ts",
    "functions/_shared/messaging.ts",
    "functions/_shared/ai.ts",
    ...(["operations", "worker", "integration-admin"].includes(name)
      ? ["functions/_shared/media.ts"]
      : []),
    ...(["operations", "worker"].includes(name)
      ? ["functions/_shared/chat-media.ts"]
      : []),
    ...(name === "operations"
      ? [
          "functions/_shared/reply-dispatch.ts",
          "functions/_shared/documents.ts",
        ]
      : []),
    `functions/${name}/index.ts`,
  ];
  const external = new Set();
  return files
    .map((file) =>
      readFileSync(new URL(file, root), "utf8").replace(
        /import\s+(?:type\s+)?\{[^}]+\}\s*from\s*["']([^"']+)["'];?/gs,
        (whole, from) => {
          if (from.startsWith(".")) return "";
          const canonical = whole.replace(/\s+/g, " ").trim();
          if (external.has(canonical)) return "";
          external.add(canonical);
          return whole;
        },
      ),
    )
    .join("\n")
    .replaceAll(
      "if (import.meta.main) Deno.serve(handler);",
      "Deno.serve(handler);",
    )
    .replaceAll(
      "if(import.meta.main)Deno.serve(handler);",
      "Deno.serve(handler);",
    );
}
export async function deployOperations({
  apply = false,
  token,
  fetchImpl = fetch,
} = {}) {
  const files = readdirSync(new URL("migrations/", root))
    .filter((f) => /^\d+_.+\.sql$/.test(f) && f.split("_")[0] > "202612280002")
    .sort();
  const functions = ["gateway", "operations", "worker", "whatsapp-webhook"];
  if (!apply)
    return {
      mode: "plan",
      project: PROJECT_REF,
      migrations: files,
      functions,
      outboundEnabled: false,
    };
  if (!token) throw new Error("Credencial administrativa privada ausente.");
  const api = `https://api.supabase.com/v1/projects/${PROJECT_REF}`;
  async function req(path, { method = "GET", body } = {}) {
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
        `Operação administrativa HTTP ${response.status} em ${path}; confira o estado antes de repetir.`,
      );
    const text = await response.text();
    return text ? JSON.parse(text) : null;
  }
  const project = await req("");
  if (
    (project.ref ?? project.id) !== PROJECT_REF ||
    project.name.toLowerCase() !== "disparai" ||
    project.status !== "ACTIVE_HEALTHY"
  )
    throw new Error("Destino não autorizado.");
  const query = (sql, read_only = false) =>
    req("/database/query", { method: "POST", body: { query: sql, read_only } });
  const history = await query(
    "select version from supabase_migrations.schema_migrations order by version",
    true,
  );
  if (!history.some((h) => h.version === "202612280002"))
    throw new Error("Migração base ausente.");
  const pending = files.filter(
    (f) => !history.some((h) => h.version === f.split("_")[0]),
  );
  if (pending.length) {
    const sql = pending
      .map((f) => {
        const text = readFileSync(new URL("migrations/" + f, root), "utf8");
        const [version, ...rest] = f.replace(/\.sql$/, "").split("_");
        const marker = "$migration_" + version + "$";
        if (text.includes(marker)) throw new Error("Delimitador inválido.");
        return `${text}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${rest.join("_")}',array[${marker}${text}${marker}]);`;
      })
      .join("\n");
    await query(
      `begin;select pg_advisory_xact_lock(hashtext('disparai:operations-deploy'));${sql}\nnotify pgrst,'reload schema';commit;`,
    );
  }
  const secrets = await req("/secrets");
  const hasWorker = secrets.some((s) => s.name === "WORKER_SECRET");
  // Explicitly keep outbound disabled throughout the audit and deployment.
  const additions = [{ name: "OUTBOUND_ENABLED", value: "false" }];
  let workerKey;
  const rotateWorker = pending.some((f) => f.startsWith("202612280010_"));
  if (!hasWorker || rotateWorker) {
    workerKey = randomBytes(32).toString("hex");
    additions.push({ name: "WORKER_SECRET", value: workerKey });
  }
  await req("/secrets", { method: "POST", body: additions });
  const deployed = [];
  for (const name of functions) {
    const source =
      name === "gateway" ? gatewayDeploymentSource() : operationalSource(name);
    const form = new FormData();
    form.append(
      "metadata",
      JSON.stringify({ name, entrypoint_path: "index.ts", verify_jwt: false }),
    );
    form.append(
      "file",
      new Blob([source], { type: "application/typescript" }),
      "index.ts",
    );
    const result = await req("/functions/deploy?slug=" + name, {
      method: "POST",
      body: form,
    });
    if (result?.status !== "ACTIVE")
      throw new Error(`Publicação ${name} não confirmada.`);
    deployed.push({ name, status: result.status, version: result.version });
  }
  // Official Supabase Cron + synchronous HTTP + Vault (no secret-bearing public queue). Dedicated worker token, never a service role key.
  await query(
    "create extension if not exists pg_cron;create extension if not exists http with schema extensions;create extension if not exists supabase_vault with schema vault;",
  );
  await query(
    readFileSync(
      new URL("migrations/202612280008_extension_privileges.sql", root),
      "utf8",
    ),
  );
  if (workerKey)
    await query(
      `begin;delete from vault.secrets where name='disparai_worker_token';select vault.create_secret('${workerKey}','disparai_worker_token','Dedicated bounded queue worker');commit;`,
    );
  const stored = await query(
    "select count(*)::int n from vault.secrets where name='disparai_worker_token'",
    true,
  );
  if (stored[0]?.n !== 1)
    throw new Error(
      "Token do worker existente sem segredo correspondente no Vault. Não foi rotacionado; confira configuração do agendador.",
    );
  await query(
    `select cron.schedule('disparai-worker','* * * * *',$cron$set statement_timeout='110s';select private.invoke_worker();$cron$);`,
  );
  const cron = await query(
    "select jobname,active,schedule from cron.job where jobname='disparai-worker'",
    true,
  );
  return {
    project: PROJECT_REF,
    appliedMigrations: pending,
    functions: deployed,
    scheduler: cron,
    outboundEnabled: false,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    if (process.argv.slice(2).some((a) => !["--plan", "--apply"].includes(a)))
      throw new Error("Use --plan ou --apply.");
    console.log(
      JSON.stringify(
        await deployOperations({
          apply: process.argv.includes("--apply"),
          token: adminTokenFromEnvironment(process.env),
        }),
      ),
    );
  } catch (e) {
    console.error(
      e instanceof Error ? e.message : "Publicação não confirmada.",
    );
    process.exitCode = 1;
  }
}
