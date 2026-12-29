import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import {
  PROJECT_REF,
  adminTokenFromEnvironment,
} from "./provision-supabase.mjs";
import { operationalSource } from "./deploy-operations.mjs";
const migrations = [
  "202612280024_chat_experience.sql",
  "202612280025_immediate_human_replies.sql",
];
export async function deployChat({
  apply = false,
  token,
  fetchImpl = fetch,
} = {}) {
  if (!apply)
    return {
      mode: "plan",
      project: PROJECT_REF,
      migrations,
      functions: ["worker", "operations"],
      changesDispatchFlags: false,
      sendsMessages: false,
    };
  if (!token) throw new Error("Credencial administrativa privada ausente.");
  const base = `https://api.supabase.com/v1/projects/${PROJECT_REF}`;
  async function req(path, { method = "GET", body } = {}) {
    const form = body instanceof FormData;
    const response = await fetchImpl(base + path, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(!form ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? (form ? body : JSON.stringify(body)) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(120000),
    });
    if (!response.ok)
      throw new Error(
        `Publicação do chat interrompida: HTTP ${response.status}. Confira o estado antes de repetir.`,
      );
    return response.json();
  }
  const project = await req("");
  if (
    (project.ref ?? project.id) !== PROJECT_REF ||
    project.name?.toLowerCase() !== "disparai" ||
    project.status !== "ACTIVE_HEALTHY"
  )
    throw new Error("Destino não autorizado.");
  const query = (sql, read_only = true) =>
    req("/database/query", { method: "POST", body: { query: sql, read_only } });
  const history = await query(
    "select version from supabase_migrations.schema_migrations order by version",
  );
  if (!history.some((h) => h.version === "202612280023"))
    throw new Error(
      "Migrações anteriores do DisparAI precisam estar aplicadas.",
    );
  const [access] = await query(
    "select current_user,has_schema_privilege(current_user,'public','create') can_create,has_table_privilege(current_user,'public.messages','insert') can_insert",
    false,
  );
  if (!access?.can_create || !access.can_insert)
    throw new Error(
      "O token foi aceito, mas só tem leitura no banco. Habilite Database / SQL em Read and write para o projeto DISPARAI; nenhuma alteração foi aplicada.",
    );
  const [stored] = await query(
    "select decrypted_secret from vault.decrypted_secrets where name='disparai_worker_token'",
  );
  if (!stored?.decrypted_secret)
    throw new Error(
      "Credencial existente do worker indisponível; nenhuma rotação realizada.",
    );
  async function health() {
    const response = await fetchImpl(
      `https://${PROJECT_REF}.supabase.co/functions/v1/worker`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${stored.decrypted_secret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode: "health" }),
        redirect: "error",
        signal: AbortSignal.timeout(30000),
      },
    );
    if (!response.ok)
      throw new Error("Não foi possível verificar a saúde do worker.");
    return response.json();
  }
  const before = await health();
  const pending = migrations.filter(
    (file) => !history.some((h) => h.version === file.split("_")[0]),
  );
  if (pending.length) {
    const statements = pending
      .map((file) => {
        const sql = readFileSync(
          new URL(`../supabase/migrations/${file}`, import.meta.url),
          "utf8",
        );
        const [version, ...parts] = file.replace(/\.sql$/, "").split("_");
        const marker = `$chat_migration_${version}$`;
        if (sql.includes(marker)) throw new Error("Delimitador inválido.");
        return `${sql}\ninsert into supabase_migrations.schema_migrations(version,name,statements) values('${version}','${parts.join("_")}',array[${marker}${sql}${marker}]);`;
      })
      .join("\n");
    await query(
      `begin;select pg_advisory_xact_lock(hashtext('disparai:operations-deploy'));${statements}\nnotify pgrst,'reload schema';commit;`,
      false,
    );
  }
  const deployed = [];
  for (const name of ["worker", "operations"]) {
    const form = new FormData();
    form.append(
      "metadata",
      JSON.stringify({ name, entrypoint_path: "index.ts", verify_jwt: false }),
    );
    form.append(
      "file",
      new Blob([operationalSource(name)], { type: "application/typescript" }),
      "index.ts",
    );
    const result = await req(`/functions/deploy?slug=${name}`, {
      method: "POST",
      body: form,
    });
    if (result?.status !== "ACTIVE")
      throw new Error(`Publicação ${name} não confirmada.`);
    deployed.push({ name, status: result.status, version: result.version });
    if (name === "worker") {
      const after = await health();
      if (
        after.chat_media_version !== 1 ||
        ["outbound_enabled", "human_replies_enabled", "campaigns_enabled"].some(
          (k) => after[k] !== before[k],
        )
      )
        throw new Error(
          "Saúde do chat ou preservação das flags não confirmada. Ativação interrompida.",
        );
    }
  }
  const [verified] = await query(
    "select c.relrowsecurity as rls, exists(select 1 from storage.buckets where id='chat-media' and not public) as private_bucket, to_regprocedure('public.enqueue_chat_message(uuid,uuid,bigint,uuid,text,uuid,uuid,text)') is not null and to_regprocedure('public.claim_human_reply(uuid,uuid,uuid)') is not null as queue_rpc from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname='chat_media_assets'",
  );
  if (!verified?.rls || !verified.private_bucket || !verified.queue_rpc)
    throw new Error("Verificação do banco do chat não confirmada.");
  return {
    project: PROJECT_REF,
    appliedMigrations: pending,
    functions: deployed,
    privateMedia: true,
    dispatchFlagsPreserved: true,
    messagesSent: 0,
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
        await deployChat({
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
