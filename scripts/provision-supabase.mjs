import { pathToFileURL } from "node:url";
import { buildSetupSql } from "./bundle-db.mjs";

export const PROJECT_REF = "benxvkkscvnouuosdtyx";
const API_ORIGIN = "https://api.supabase.com";
const setupSql = buildSetupSql();
const expectedTables = [
  ...new Set(
    [...setupSql.matchAll(/create table public\.(\w+)\s*\(/g)].map(
      (match) => match[1],
    ),
  ),
];

export function adminTokenFromEnvironment(environment) {
  return (
    environment.DISPARAI_SUPABASE_ADMIN_TOKEN?.trim() ||
    environment.SUPABASE_ACCESS_TOKEN?.trim() ||
    undefined
  );
}

export async function provisionSupabase({
  apply = false,
  verify = false,
  token,
  fetchImpl = globalThis.fetch,
} = {}) {
  const plan = {
    project: PROJECT_REF,
    mode: apply ? "apply" : verify ? "verify" : "plan",
    tables: expectedTables.length,
  };
  if (!apply && !verify) return plan;
  if (!token?.trim())
    throw new Error(
      "Falta DISPARAI_SUPABASE_ADMIN_TOKEN (ou SUPABASE_ACCESS_TOKEN) no ambiente seguro. A chave publica nao permite administrar o banco.",
    );

  async function request(
    path,
    { method = "GET", body, mutation = false } = {},
  ) {
    let response;
    try {
      response = await fetchImpl(API_ORIGIN + path, {
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(60000),
      });
    } catch {
      throw new Error(
        mutation
          ? "Resultado da instalacao nao confirmado. Nao ha reenvio automatico; confira o estado do banco antes de repetir."
          : "Nao foi possivel acessar a API administrativa do Supabase.",
      );
    }
    if (!response.ok) {
      throw new Error(
        mutation
          ? `Instalacao nao confirmada (HTTP ${response.status}). Confira o banco antes de repetir.`
          : `Operacao administrativa falhou (HTTP ${response.status}). Verifique o estado do projeto e as permissoes.`,
      );
    }
    try {
      return await response.json();
    } catch {
      throw new Error(
        mutation
          ? "Resposta de instalacao nao confirmada. Confira o banco antes de repetir."
          : "Resposta administrativa em formato inesperado.",
      );
    }
  }
  async function query(
    sql,
    { readOnly = true, parameters, mutation = false } = {},
  ) {
    return request(`/v1/projects/${PROJECT_REF}/database/query`, {
      method: "POST",
      mutation,
      body: {
        query: sql,
        read_only: readOnly,
        disable_statement_timeout: false,
        ...(parameters ? { parameters } : {}),
      },
    });
  }

  const project = await request(`/v1/projects/${PROJECT_REF}`);
  if (
    (project.ref ?? project.id) !== PROJECT_REF ||
    String(project.name).toLowerCase() !== "disparai"
  )
    throw new Error(
      "O projeto retornado nao e o DISPARAI autorizado. Nenhuma alteracao foi feita.",
    );
  if (project.status !== "ACTIVE_HEALTHY")
    throw new Error(
      "O projeto DISPARAI nao esta pronto. Nenhuma alteracao foi feita.",
    );

  if (apply) {
    const preflight = await query(
      "select to_regclass('public.organizations')::text as existing",
    );
    if (
      !Array.isArray(preflight) ||
      preflight.length !== 1 ||
      !Object.hasOwn(preflight[0], "existing")
    )
      throw new Error(
        "Nao foi possivel verificar o estado inicial. Nenhuma alteracao foi feita.",
      );
    if (preflight[0].existing !== null)
      throw new Error(
        "A estrutura ja existe. A instalacao foi interrompida para preservar os dados.",
      );

    await query(setupSql, { readOnly: false, mutation: true });
  }
  if (!expectedTables.every((name) => /^[a-z_]+$/.test(name)))
    throw new Error("Nome de tabela invalido nas migrations.");
  const tableNames = expectedTables.map((name) => "'" + name + "'").join(",");
  // Management API read-only queries fail when its wrapper is prepared with parameters.
  // These identifiers come only from repository migrations and are strictly validated above.
  const verification = await query(
    `select count(*)::int as tables, count(*) filter (where c.relrowsecurity)::int as protected from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relname in (${tableNames})`,
  );
  if (
    !Array.isArray(verification) ||
    Number(verification[0]?.tables) !== expectedTables.length ||
    Number(verification[0]?.protected) !== expectedTables.length
  )
    throw new Error(
      "A instalacao foi solicitada, mas a verificacao das tabelas e do RLS nao confirmou o resultado. Nao repita automaticamente.",
    );
  return {
    ...plan,
    verified: true,
    protectedTables: Number(verification[0].protected),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const args = process.argv.slice(2);
    if (args.some((arg) => !["--apply", "--plan", "--verify"].includes(arg)))
      throw new Error(
        "Use --plan, --verify ou --apply. O projeto de destino e fixo.",
      );
    const result = await provisionSupabase({
      apply: args.includes("--apply"),
      verify: args.includes("--verify"),
      token: adminTokenFromEnvironment(process.env),
    });
    console.log(JSON.stringify(result));
  } catch (error) {
    console.error(
      error instanceof Error
        ? error.message
        : "A configuracao nao foi concluida.",
    );
    process.exitCode = 1;
  }
}
