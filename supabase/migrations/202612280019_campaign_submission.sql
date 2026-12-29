-- Explicit immediate/scheduled activation, with a stable client request per submission.
create table private.campaign_submissions (
 organization_id uuid not null references public.organizations(id) on delete cascade,id uuid not null,campaign_id uuid not null,
 fingerprint text not null,result jsonb not null,created_at timestamptz not null default now(),primary key(organization_id,id),
 foreign key(organization_id,campaign_id) references public.campaigns(organization_id,id) on delete cascade
);
revoke all on private.campaign_submissions from public,anon,authenticated,service_role;
create function public.campaign_audience_summary(org uuid,contacts uuid[]) returns jsonb language plpgsql stable security definer set search_path='' as $$declare total integer;allowed integer;begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão para ativar campanhas';end if;
 if coalesce(cardinality(contacts),0) not between 1 and 5000 or exists(select 1 from unnest(contacts) x where x is null or not exists(select 1 from public.contacts c where c.organization_id=org and c.id=x)) then raise exception 'Selecione até 5.000 contatos desta empresa';end if;
 select count(*),count(*) filter(where exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is null and cc.granted_at<=now()) and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id)) into total,allowed from public.contacts c where c.organization_id=org and c.id=any(contacts);
 return jsonb_build_object('total',total,'authorized',allowed,'excluded',total-allowed);
end $$;
revoke all on function public.campaign_audience_summary(uuid,uuid[]) from public,anon;
grant execute on function public.campaign_audience_summary(uuid,uuid[]) to authenticated;
alter table public.campaign_recipients drop constraint campaign_recipients_status_check;
alter table public.campaign_recipients add constraint campaign_recipients_status_check check(status in ('pending','sent','delivered','read','responded','failed','opted_out','skipped'));

create or replace function public.prepare_campaign(org uuid, campaign uuid) returns integer language plpgsql security definer set search_path='' as $$ declare c public.campaigns; n integer; begin
if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão'; end if;
select * into c from public.campaigns where organization_id=org and id=campaign for update;
if c.id is null or c.status<>'draft' then raise exception 'Campanha não está em rascunho'; end if;
if not exists(select 1 from public.templates where organization_id=org and id=c.template_id and connection_id=c.connection_id and status='APPROVED') then raise exception 'Template sem aprovação'; end if;
if not exists(select 1 from public.connections where organization_id=org and id=c.connection_id and status='open') then raise exception 'Número sem conexão verificada'; end if;
perform 1 from public.contacts ct join public.campaign_recipients cr on cr.contact_id=ct.id and cr.organization_id=ct.organization_id where cr.organization_id=org and cr.campaign_id=campaign order by ct.id for update of ct;
insert into public.message_queue(organization_id,campaign_id,recipient_id,available_at,idempotency_key)
select org,campaign,r.id,greatest(now(),coalesce(c.scheduled_at,now())),campaign::text||':'||r.contact_id::text from public.campaign_recipients r
where r.organization_id=org and r.campaign_id=campaign and exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=r.contact_id and cc.revoked_at is null and cc.granted_at<=now()) and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=r.contact_id) on conflict do nothing;
get diagnostics n=row_count;
update public.campaign_recipients r set status=case when exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=r.contact_id) then 'opted_out' else 'skipped' end where r.organization_id=org and r.campaign_id=campaign and not exists(select 1 from public.message_queue q where q.organization_id=org and q.recipient_id=r.id and q.campaign_id=campaign);
if n=0 then raise exception 'Nenhum destinatário autorizado'; end if;
update public.campaigns set status=case when c.scheduled_at>now() then 'scheduled' else 'queued' end where id=campaign;
return n; end $$;
create function public.submit_campaign(org uuid,request_id uuid,configuration jsonb,delivery_mode text,confirmed_count integer) returns jsonb language plpgsql security definer set search_path='' as $$
declare cached private.campaign_submissions;fingerprint text;ids uuid[];summary jsonb;c uuid;queued integer;scheduled timestamptz;result jsonb;begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão para ativar campanhas';end if;
 if request_id is null or delivery_mode not in ('now','schedule') or delivery_mode is null or jsonb_typeof(configuration) is distinct from 'object' or octet_length(configuration::text)>1048576 then raise exception 'Solicitação de campanha inválida';end if;
 fingerprint:=md5(delivery_mode||configuration::text||coalesce(confirmed_count::text,''));
 perform pg_advisory_xact_lock(hashtextextended(org::text||request_id::text,0));
 select * into cached from private.campaign_submissions s where s.organization_id=org and s.id=request_id;
 if found then
  if cached.fingerprint<>fingerprint then raise exception 'Esta solicitação já foi concluída com outros dados. Revise novamente';end if;
  return cached.result||jsonb_build_object('repeated',true,'status',(select status from public.campaigns where organization_id=org and id=cached.campaign_id));
 end if;
 if jsonb_typeof(configuration->'contacts') is distinct from 'array' or jsonb_array_length(configuration->'contacts') not between 1 and 5000 or jsonb_typeof(coalesce(configuration->'variables_data','{}')) is distinct from 'object' then raise exception 'Destinatários ou variáveis inválidos';end if;
 select array_agg(distinct value::uuid) into ids from jsonb_array_elements_text(configuration->'contacts');
 perform 1 from public.contacts ct where ct.organization_id=org and ct.id=any(ids) order by ct.id for update;
 summary:=public.campaign_audience_summary(org,ids);
 if (summary->>'authorized')::integer=0 then raise exception 'Nenhum destinatário autorizado. Registre o consentimento antes de enviar';end if;
 if confirmed_count is distinct from (summary->>'authorized')::integer then raise exception 'A autorização dos destinatários mudou. Revise e confirme novamente';end if;
 if delivery_mode='schedule' then scheduled:=(configuration->>'scheduled')::timestamptz;if scheduled is null or scheduled<=now() then raise exception 'Informe uma data e um horário futuros para agendar';end if;end if;
 c:=public.save_campaign(org,configuration->>'campaign_name',(configuration->>'connection')::uuid,(configuration->>'template')::uuid,ids,coalesce(configuration->'variables_data','{}'),scheduled,(configuration->>'agent')::uuid,(configuration->>'audience_list')::uuid);
 queued:=public.prepare_campaign(org,c);
 result:=jsonb_build_object('campaign_id',c,'queued',queued,'total',summary->'total','excluded',summary->'excluded','scheduled_at',scheduled,'mode',delivery_mode,'status',case when delivery_mode='schedule' then 'scheduled' else 'queued' end,'repeated',false);
 insert into private.campaign_submissions(organization_id,id,campaign_id,fingerprint,result) values(org,request_id,c,fingerprint,result);
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,metadata) values(org,auth.uid(),'campaign.confirmed.'||delivery_mode,'campaign',c,result);
 return result;
end $$;
revoke all on function public.submit_campaign(uuid,uuid,jsonb,text,integer) from public,anon;
grant execute on function public.submit_campaign(uuid,uuid,jsonb,text,integer) to authenticated;
