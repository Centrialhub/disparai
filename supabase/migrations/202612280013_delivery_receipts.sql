-- A Meta receipt can arrive before the send acknowledgement binds external_id.
-- Reconcile the previously authenticated receipt instead of replacing it with sent.
create index webhook_status_receipts on public.webhook_events using gin(payload jsonb_path_ops)
  where provider='meta';
create function private.reconcile_message_receipt() returns trigger
language plpgsql security definer set search_path='' as $$
declare receipt text; begin
 if new.direction<>'outbound' or new.external_id is null then return new; end if;
 select s->>'status' into receipt
 from public.webhook_events w
 cross join lateral jsonb_array_elements(coalesce(w.payload->'statuses','[]'::jsonb)) s
 where w.organization_id=new.organization_id and w.provider='meta'
   and w.payload @> jsonb_build_object('statuses',jsonb_build_array(jsonb_build_object('id',new.external_id)))
   and s->>'id'=new.external_id and s->>'status' in ('sent','failed','delivered','read')
 order by case s->>'status' when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 else 1 end desc,w.created_at desc
 limit 1;
 if new.status='read' or receipt='read' then new.status:='read';
 elsif new.status='delivered' or receipt='delivered' then new.status:='delivered';
 elsif receipt is not null then new.status:=receipt; end if;
 if tg_op='UPDATE' then
   if old.status='read' then new.status:='read';
   elsif old.status='delivered' and new.status<>'read' then new.status:='delivered';end if;
 end if;
 return new;
end $$;
revoke all on function private.reconcile_message_receipt() from public,anon,authenticated,service_role;
create trigger reconcile_message_receipt before insert or update of status,external_id
 on public.messages for each row execute function private.reconcile_message_receipt();
