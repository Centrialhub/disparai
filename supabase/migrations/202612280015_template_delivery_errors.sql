-- Keep asynchronous Meta error codes visible without exposing raw provider payloads.
alter table public.campaign_recipients add column delivery_error_code integer check(delivery_error_code>0);
create or replace function private.reconcile_campaign_receipt() returns trigger language plpgsql security definer set search_path='' as $$
declare receipt text;error_code integer;begin
 if new.external_message_id is null or new.status in ('responded','opted_out') then return new;end if;
 select s->>'status',case when s#>>'{errors,0,code}' ~ '^[0-9]{1,9}$' then (s#>>'{errors,0,code}')::integer end into receipt,error_code from public.webhook_events w cross join lateral jsonb_array_elements(coalesce(w.payload->'statuses','[]'::jsonb)) s
 where w.organization_id=new.organization_id and w.provider='meta'
 and w.payload @> jsonb_build_object('statuses',jsonb_build_array(jsonb_build_object('id',new.external_message_id)))
 and s->>'id'=new.external_message_id and s->>'status' in ('sent','failed','delivered','read')
 order by case s->>'status' when 'read' then 4 when 'delivered' then 3 when 'failed' then 2 else 1 end desc,w.created_at desc limit 1;
 if new.status='read' or receipt='read' then new.status:='read';
 elsif new.status='delivered' or receipt='delivered' then new.status:='delivered';
 elsif receipt is not null then new.status:=receipt;end if;
 if tg_op='UPDATE' then
  if old.status in ('responded','opted_out','read') then new.status:=old.status;
  elsif old.status='delivered' and new.status<>'read' then new.status:='delivered';end if;
 end if;
 if new.status='failed' then new.delivery_error_code:=coalesce(error_code,new.delivery_error_code);else new.delivery_error_code:=null;end if;return new;
end $$;

update public.campaign_recipients set status=status where external_message_id is not null and status='failed';
