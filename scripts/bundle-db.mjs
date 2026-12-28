import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
const migrations = new URL("../supabase/migrations/", import.meta.url);
export function buildMigrationHistorySql() {
  const files = readdirSync(migrations)
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort();
  const records = files.map((file) => {
    const match = /^(\d+)_(.+)\.sql$/.exec(file);
    const body = readFileSync(new URL(file, migrations), "utf8");
    const marker = "$disparai_migration_" + match[1] + "$";
    if (body.includes(marker))
      throw new Error("Migration contains the history delimiter.");
    return (
      "insert into supabase_migrations.schema_migrations(version,name,statements) values ('" +
      match[1] +
      "','" +
      match[2].replaceAll("'", "''") +
      "',array[" +
      marker +
      body +
      marker +
      "]) on conflict(version) do nothing;"
    );
  });
  return [
    "create schema if not exists supabase_migrations;",
    "create table if not exists supabase_migrations.schema_migrations(version text not null primary key);",
    "alter table supabase_migrations.schema_migrations add column if not exists statements text[];",
    "alter table supabase_migrations.schema_migrations add column if not exists name text;",
    "revoke all on schema supabase_migrations from public,anon,authenticated;",
    ...records,
  ].join("\n");
}
export function buildSetupSql() {
  const files = readdirSync(migrations)
    .filter((name) => /^\d+_.+\.sql$/.test(name))
    .sort();
  const content = files
    .map(
      (name) =>
        `\n-- Migration: ${name}\n${readFileSync(new URL(name, migrations), "utf8")}`,
    )
    .join("\n");
  return `-- DISPARAI / IntegraLabs\n-- Execute SOMENTE no novo projeto DISPARAI: benxvkkscvnouuosdtyx.\n-- Gera tabelas, RLS, funcoes e buckets privados. Nao envia mensagens.\n-- Arquivo gerado das migrations; nao contem credenciais.\nbegin;\nselect pg_advisory_xact_lock(hashtext('disparai:initial-setup'));\ndo $disparai_guard$\nbegin\n  if to_regclass('public.organizations') is not null then\n    raise exception 'A estrutura organizations ja existe. Nenhuma alteracao foi feita; revise as migrations antes de repetir.';\n  end if;\nend\n$disparai_guard$;\n${content}\n${buildMigrationHistorySql()}\nnotify pgrst, 'reload schema';\ncommit;\nselect 'Estrutura do Disparai instalada' as resultado,\n  (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and c.relrowsecurity) as tabelas_com_rls;\n`;
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const target = new URL("../supabase/INSTALAR-DISPARAI.sql", import.meta.url);
  writeFileSync(target, buildSetupSql());
  console.log("SQL de instalacao gerado:", fileURLToPath(target));
}
