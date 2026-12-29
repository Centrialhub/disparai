-- Explicit bulk declaration for saved draft recipients or the unsaved campaign selection.
create table private.campaign_consent_requests (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 id uuid not null,fingerprint text not null,result jsonb not null,created_at timestamptz not null default now(),primary key(organization_id,id)
);
revoke all on private.campaign_consent_requests from public,anon,authenticated,service_role;
create function public.confirm_campaign_consent(org uuid,request_id uuid,confirmed boolean,consent_source text,consent_evidence text,campaign uuid default null,contacts uuid[] default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare ids uuid[];previous private.campaign_consent_requests;fingerprint text;result jsonb;campaign_status text;total integer;registered integer;existing integer;excluded integer;begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Apenas administradores e supervisores podem confirmar autorizações';end if;
 if confirmed is distinct from true or request_id is null then raise exception 'Confirme que todos os destinatários já autorizaram mensagens pelo WhatsApp';end if;
 if length(trim(coalesce(consent_source,''))) not between 3 and 200 or length(trim(coalesce(consent_evidence,''))) not between 10 and 2000 then raise exception 'A declaração de autorização está incompleta';end if;
 if (campaign is null)=(contacts is null) then raise exception 'Informe uma campanha ou os destinatários selecionados';end if;
 if campaign is not null then
  select c.status into campaign_status from public.campaigns c where c.organization_id=org and c.id=campaign for update;
  if not found then raise exception 'Campanha não encontrada nesta empresa';end if;
  if campaign_status<>'draft' then raise exception 'A confirmação em lote está disponível nos rascunhos. Campanhas já ativadas não serão alteradas';end if;
  select array_agg(r.contact_id order by r.contact_id) into ids from public.campaign_recipients r where r.organization_id=org and r.campaign_id=campaign;
 else
  if cardinality(contacts) not between 1 and 5000 or array_position(contacts,null) is not null then raise exception 'Selecione de 1 a 5.000 destinatários';end if;
  select array_agg(distinct x order by x) into ids from unnest(contacts) x;
 end if;
 total:=coalesce(cardinality(ids),0);
 if total not between 1 and 5000 then raise exception 'Selecione de 1 a 5.000 destinatários';end if;
 if (select count(*) from public.contacts c where c.organization_id=org and c.id=any(ids))<>total then raise exception 'Há destinatários inválidos para esta empresa';end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text||':campaign-consent',0));
 fingerprint:=md5(coalesce(campaign::text,'selected')||ids::text||trim(consent_source)||trim(consent_evidence));
 select * into previous from private.campaign_consent_requests r where r.organization_id=org and r.id=request_id;
 if found then
  if previous.fingerprint<>fingerprint then raise exception 'Os destinatários ou a declaração mudaram. Reabra a confirmação';end if;
  return previous.result||jsonb_build_object('repeated',true);
 end if;
 perform 1 from public.contacts c where c.organization_id=org and c.id=any(ids) order by c.id for update;
 select count(*) into existing from public.contacts c where c.organization_id=org and c.id=any(ids) and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id) and exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is null and cc.granted_at<=now());
 select count(*) into excluded from public.contacts c where c.organization_id=org and c.id=any(ids) and (exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id) or (exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is not null) and not exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is null and cc.granted_at<=now())));
 insert into public.contact_consents(organization_id,contact_id,source,evidence,granted_at,recorded_by)
 select org,c.id,trim(consent_source),trim(consent_evidence),now(),auth.uid() from public.contacts c where c.organization_id=org and c.id=any(ids)
 and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id)
 and not exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and (cc.revoked_at is not null or cc.granted_at<=now()));
 get diagnostics registered=row_count;
 result:=jsonb_build_object('campaign_id',campaign,'total',total,'registered',registered,'already_authorized',existing,'excluded',excluded,'repeated',false);
 insert into private.campaign_consent_requests(organization_id,id,fingerprint,result) values(org,request_id,fingerprint,result);
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,metadata) values(org,auth.uid(),'consent.campaign.confirmed','campaign',coalesce(campaign,request_id),result||jsonb_build_object('source',trim(consent_source),'evidence',trim(consent_evidence),'declaration','Operador confirma autorização prévia dos destinatários para WhatsApp'));
 return result;
end $$;
revoke all on function public.confirm_campaign_consent(uuid,uuid,boolean,text,text,uuid,uuid[]) from public,anon;
grant execute on function public.confirm_campaign_consent(uuid,uuid,boolean,text,text,uuid,uuid[]) to authenticated;
