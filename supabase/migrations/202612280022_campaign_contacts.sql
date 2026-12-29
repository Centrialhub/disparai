-- Append recipients only to drafts. This operation never queues or sends messages.
create table private.campaign_contact_requests (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 id uuid not null,campaign_id uuid not null,fingerprint text not null,result jsonb not null,
 primary key(organization_id,id), foreign key(organization_id,campaign_id) references public.campaigns(organization_id,id) on delete cascade
);
revoke all on private.campaign_contact_requests from public,anon,authenticated,service_role;
create function public.add_campaign_contact(org uuid,campaign uuid,entry jsonb,request_id uuid,consent_declaration jsonb default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.campaigns;ct public.contacts;previous private.campaign_contact_requests;fingerprint text;result jsonb;added integer;consent_status text:='not_provided';begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Apenas administradores e supervisores podem incluir destinatários';end if;
 if request_id is null or jsonb_typeof(entry) is distinct from 'object' or coalesce(entry->>'phone','') !~ '^\+[1-9][0-9]{7,14}$' or coalesce(length(entry->>'name'),0)>200 or coalesce(length(entry->>'email'),0)>254 then raise exception 'Informe um telefone válido com DDD';end if;
 if consent_declaration is not null and (jsonb_typeof(consent_declaration) is distinct from 'object' or consent_declaration->'confirmed' is distinct from 'true'::jsonb or length(trim(coalesce(consent_declaration->>'source',''))) not between 3 and 200 or length(trim(coalesce(consent_declaration->>'evidence',''))) not between 10 and 2000) then raise exception 'Confirme a autorização e informe origem e referência';end if;
 select * into c from public.campaigns where organization_id=org and id=campaign for update;
 if not found then raise exception 'Campanha não encontrada nesta empresa';end if;
 if c.status<>'draft' then raise exception 'Só é possível incluir números em campanhas em rascunho. Campanhas já ativadas preservam seus destinatários';end if;
 fingerprint:=md5(campaign::text||entry::text||coalesce(consent_declaration::text,''));
 perform pg_advisory_xact_lock(hashtextextended(org::text||':campaign-contact',0));
 select * into previous from private.campaign_contact_requests r where r.organization_id=org and r.id=request_id;
 if found then
  if previous.fingerprint<>fingerprint then raise exception 'Esta inclusão já foi concluída com outros dados. Reabra o formulário';end if;
  return previous.result||jsonb_build_object('repeated',true);
 end if;
 if (select count(*) from public.campaign_recipients r where r.organization_id=org and r.campaign_id=campaign)>=5000 and not exists(select 1 from public.campaign_recipients r join public.contacts existing_contact on existing_contact.organization_id=r.organization_id and existing_contact.id=r.contact_id where r.organization_id=org and r.campaign_id=campaign and existing_contact.phone=entry->>'phone') then raise exception 'A campanha pode ter até 5.000 destinatários';end if;
 insert into public.contacts(organization_id,name,phone,email,source) values(org,coalesce(nullif(trim(entry->>'name'),''),entry->>'phone'),entry->>'phone',nullif(trim(entry->>'email'),''),'inclusão manual em campanha') on conflict(organization_id,phone) do nothing;
 select * into ct from public.contacts where organization_id=org and phone=entry->>'phone' for update;
 if consent_declaration is not null then
  if exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=ct.id) or exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=ct.id and cc.revoked_at is not null) then consent_status:='excluded';
  elsif exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=ct.id and cc.revoked_at is null and cc.granted_at<=now()) then consent_status:='existing';
  else
   perform public.record_consent(org,ct.id,trim(consent_declaration->>'source'),trim(consent_declaration->>'evidence'),now());consent_status:='registered';
  end if;
 end if;
 insert into public.campaign_recipients(organization_id,campaign_id,contact_id) values(org,campaign,ct.id) on conflict(organization_id,campaign_id,contact_id) do nothing;
 get diagnostics added=row_count;
 result:=jsonb_build_object('campaign_id',campaign,'contact_id',ct.id,'added',added=1,'repeated',false,'consent_status',consent_status,'authorized',exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=ct.id and cc.revoked_at is null and cc.granted_at<=now()) and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=ct.id));
 insert into private.campaign_contact_requests(organization_id,id,campaign_id,fingerprint,result) values(org,request_id,campaign,fingerprint,result);
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,metadata) values(org,auth.uid(),'campaign.contact.add','campaign',campaign,result);
 return result;
end $$;
revoke all on function public.add_campaign_contact(uuid,uuid,jsonb,uuid,jsonb) from public,anon;
grant execute on function public.add_campaign_contact(uuid,uuid,jsonb,uuid,jsonb) to authenticated;
