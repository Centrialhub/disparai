-- A timed-out worker cannot release or use a newer worker's lease.
alter table private.worker_state add column lease_token uuid;
create function public.worker_acquire_token(token uuid) returns boolean language plpgsql security definer set search_path='' as $$ begin
if token is null then return false; end if;
update private.worker_state set lease_until=now()+interval '120 seconds',lease_token=token where id=1 and (lease_until is null or lease_until<now());return found;end $$;
create function public.worker_release_token(token uuid) returns void language sql security definer set search_path='' as $$update private.worker_state set lease_until=null,lease_token=null where id=1 and lease_token=token;$$;
create function public.claim_delivery_owned(kind text, token uuid) returns jsonb language plpgsql security definer set search_path='' as $$begin
perform 1 from private.worker_state where id=1 and lease_token=token and lease_until>now() for update;
if not found then raise exception 'Worker lease expired';end if;return public.claim_delivery(kind);end $$;
create function public.claim_ai_owned(token uuid) returns jsonb language plpgsql security definer set search_path='' as $$begin
perform 1 from private.worker_state where id=1 and lease_token=token and lease_until>now() for update;
if not found then raise exception 'Worker lease expired';end if;return public.claim_ai();end $$;
revoke all on function public.worker_acquire_token(uuid),public.worker_release_token(uuid),public.claim_delivery_owned(text,uuid),public.claim_ai_owned(uuid) from public,anon,authenticated;
grant execute on function public.worker_acquire_token(uuid),public.worker_release_token(uuid),public.claim_delivery_owned(text,uuid),public.claim_ai_owned(uuid) to service_role;
revoke execute on function public.worker_acquire(),public.worker_release(),public.claim_delivery(text),public.claim_ai() from service_role;
