create table public.campaign_media (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id) on delete cascade,
 connection_id uuid not null,storage_path text not null,provider_media_id text not null check(provider_media_id ~ '^[0-9]{1,64}$'),
 mime_type text not null check(mime_type in ('image/jpeg','image/png')),file_size integer not null check(file_size between 1 and 5242880),
 sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),expires_at timestamptz not null,created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),unique(organization_id,id),unique(organization_id,connection_id,storage_path),
 foreign key(organization_id,connection_id) references public.connections(organization_id,id) on delete cascade,
 check(split_part(storage_path,'/',1)=organization_id::text and storage_path !~ '\.\.')
);
alter table public.campaign_media enable row level security;
revoke all on public.campaign_media from public,anon,authenticated;
grant select on public.campaign_media to authenticated;
grant all on public.campaign_media to service_role;
create policy campaign_media_read on public.campaign_media for select to authenticated using(public.has_role(organization_id));
create index campaign_media_org on public.campaign_media(organization_id,connection_id);

-- Recheck the delivery after asynchronous media preparation, immediately before POST /messages.
create function public.delivery_ready(kind text,job uuid,token uuid) returns boolean language sql stable security definer set search_path='' as $$
select case when kind='campaign' then exists(
 select 1 from public.message_queue q join public.campaigns c on c.id=q.campaign_id and c.organization_id=q.organization_id
 join public.campaign_recipients r on r.id=q.recipient_id and r.organization_id=q.organization_id
 join public.connections co on co.id=c.connection_id and co.organization_id=c.organization_id
 join public.templates t on t.id=c.template_id and t.organization_id=c.organization_id and t.connection_id=co.id
 where q.id=job and q.dispatch_token=token and q.status='leased' and q.lease_until>now()
 and c.status in ('queued','scheduled','running') and co.status='open' and co.phone_number_id is not null and t.status='APPROVED'
 and not exists(select 1 from public.opt_outs o where o.organization_id=q.organization_id and o.contact_id=r.contact_id)
 and exists(select 1 from public.contact_consents cc where cc.organization_id=q.organization_id and cc.contact_id=r.contact_id and cc.revoked_at is null and cc.granted_at<=now())
) when kind='reply' then exists(
 select 1 from public.outbound_jobs j join public.conversations c on c.id=j.conversation_id and c.organization_id=j.organization_id
 join public.connections co on co.id=c.connection_id and co.organization_id=c.organization_id
 where j.id=job and j.dispatch_token=token and j.status='leased' and j.lease_until>now()
 and c.control=j.sender_type and c.control_version=j.control_version and c.last_customer_message_at>now()-interval '24 hours'
 and co.status='open' and co.phone_number_id is not null
 and not exists(select 1 from public.opt_outs o where o.organization_id=c.organization_id and o.contact_id=c.contact_id)
) else false end;
$$;
revoke all on function public.delivery_ready(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.delivery_ready(text,uuid,uuid) to service_role;

create function private.reconcile_campaign_receipt() returns trigger language plpgsql security definer set search_path='' as $$
declare receipt text;begin
 if new.external_message_id is null or new.status in ('responded','opted_out') then return new;end if;
 select s->>'status' into receipt from public.webhook_events w cross join lateral jsonb_array_elements(coalesce(w.payload->'statuses','[]'::jsonb)) s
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
 end if;return new;
end $$;
revoke all on function private.reconcile_campaign_receipt() from public,anon,authenticated,service_role;
create trigger reconcile_campaign_receipt before insert or update of status,external_message_id on public.campaign_recipients
 for each row execute function private.reconcile_campaign_receipt();
