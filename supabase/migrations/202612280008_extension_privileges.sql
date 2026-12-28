-- pg_net can grant request-queue access by default. Only the trusted scheduler needs it.
do $$ begin
if exists(select 1 from pg_namespace where nspname='net') then
 revoke all on schema net from public,anon,authenticated;
 revoke all on all tables in schema net from public,anon,authenticated;
 revoke all on all functions in schema net from public,anon,authenticated;
end if;
if exists(select 1 from pg_namespace where nspname='vault') then
 revoke all on schema vault from public,anon,authenticated;
 revoke all on all tables in schema vault from public,anon,authenticated;
end if;
end $$;
