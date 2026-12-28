-- Do not put a reusable worker token in pg_net's managed request queue.
alter table private.worker_state add column last_invoke_at timestamptz;
alter table private.worker_state add column last_http_status integer;
create function private.invoke_worker() returns integer language plpgsql security definer set search_path='' as $$
declare token text; result integer; begin
select decrypted_secret into token from vault.decrypted_secrets where name='disparai_worker_token';
if token is null then return 0; end if;
perform extensions.http_reset_curlopt();
perform extensions.http_set_curlopt('CURLOPT_TIMEOUT_MS','95000');
select status into result from extensions.http(('POST','https://benxvkkscvnouuosdtyx.supabase.co/functions/v1/worker',array[('Content-Type','application/json'),('Authorization','Bearer '||token)]::extensions.http_header[],'application/json','{}')::extensions.http_request);
perform extensions.http_reset_curlopt();
update private.worker_state set last_invoke_at=now(),last_http_status=result where id=1;
return result;
exception when others then
 perform extensions.http_reset_curlopt();
 update private.worker_state set last_invoke_at=now(),last_http_status=0 where id=1;
 return 0;
end $$;
revoke all on function private.invoke_worker() from public,anon,authenticated,service_role;
