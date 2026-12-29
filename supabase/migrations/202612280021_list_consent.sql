-- Explicit operator attestation only. No opt-out is removed and no campaign is queued.
create table private.list_consent_requests (
 organization_id uuid not null references public.organizations(id) on delete cascade,
 id uuid not null, fingerprint text not null, result jsonb not null,
 created_at timestamptz not null default now(), primary key(organization_id,id)
);
revoke all on private.list_consent_requests from public,anon,authenticated,service_role;
create function public.confirm_list_consent(org uuid,list_id uuid,request_id uuid,confirmed boolean,consent_source text,consent_evidence text,phones text[] default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare ids uuid[];previous private.list_consent_requests;fingerprint text;result jsonb;total integer;registered integer;existing integer;excluded integer;begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Apenas administradores e supervisores podem confirmar autorizações';end if;
 if confirmed is distinct from true or request_id is null then raise exception 'Confirme que os leads já autorizaram mensagens pelo WhatsApp';end if;
 if length(trim(coalesce(consent_source,''))) not between 3 and 200 or length(trim(coalesce(consent_evidence,''))) not between 10 and 2000 then raise exception 'Informe a origem e uma referência da autorização dos leads';end if;
 if phones is not null and cardinality(phones) not between 1 and 5000 then raise exception 'Informe até 5.000 contatos';end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text||':list-consent',0));
 if not exists(select 1 from public.contact_lists l where l.organization_id=org and l.id=list_id) then raise exception 'Lista não encontrada nesta empresa';end if;
 fingerprint:=md5(list_id::text||trim(consent_source)||trim(consent_evidence)||coalesce(phones::text,'all'));
 select * into previous from private.list_consent_requests r where r.organization_id=org and r.id=request_id;
 if found then
  if previous.fingerprint<>fingerprint then raise exception 'Esta confirmação já foi concluída com outros dados. Reabra o formulário';end if;
  return previous.result||jsonb_build_object('repeated',true);
 end if;
 select array_agg(c.id order by c.id) into ids from public.contacts c join public.contact_list_members m on m.organization_id=c.organization_id and m.contact_id=c.id where c.organization_id=org and m.list_id=confirm_list_consent.list_id and (phones is null or c.phone=any(phones));
 total:=coalesce(cardinality(ids),0);
 if total not between 1 and 5000 then raise exception 'Selecione uma lista com 1 a 5.000 contatos';end if;
 -- opt_out locks the same contact rows. Re-check all exclusions after obtaining locks.
 perform 1 from public.contacts c where c.organization_id=org and c.id=any(ids) order by c.id for update;
 select count(*) into excluded from public.contacts c where c.organization_id=org and c.id=any(ids) and (exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id) or exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is not null));
 select count(*) into existing from public.contacts c where c.organization_id=org and c.id=any(ids) and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id) and not exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is not null) and exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is null and cc.granted_at<=now());
 insert into public.contact_consents(organization_id,contact_id,source,evidence,granted_at,recorded_by)
 select org,c.id,trim(consent_source),trim(consent_evidence),now(),auth.uid() from public.contacts c where c.organization_id=org and c.id=any(ids)
 and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id)
 and not exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and (cc.revoked_at is not null or cc.granted_at<=now()));
 get diagnostics registered=row_count;
 result:=jsonb_build_object('list_id',list_id,'total',total,'registered',registered,'already_authorized',existing,'excluded',excluded,'repeated',false);
 insert into private.list_consent_requests(organization_id,id,fingerprint,result) values(org,request_id,fingerprint,result);
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,metadata) values(org,auth.uid(),'consent.list.confirmed','contact_list',list_id,result||jsonb_build_object('source',trim(consent_source),'evidence',trim(consent_evidence),'declaration','Leads já autorizaram mensagens pelo WhatsApp; confirmação registrada pelo operador'));
 return result;
end $$;
revoke all on function public.confirm_list_consent(uuid,uuid,uuid,boolean,text,text,text[]) from public,anon;
grant execute on function public.confirm_list_consent(uuid,uuid,uuid,boolean,text,text,text[]) to authenticated;

create function public.import_authorized_contact_list(org uuid,list_name text,entries jsonb,request_id uuid,filename text,consent_source text,consent_evidence text,confirmed boolean,list_id uuid default null,update_existing boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare imported jsonb;consent jsonb;begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão para confirmar autorizações';end if;
 if confirmed is distinct from true then raise exception 'Confirme a autorização dos leads';end if;
 perform pg_advisory_xact_lock(hashtextextended(org::text||':list-consent',0));
 if list_id is null then
  imported:=public.import_contact_list(org,list_name,entries,request_id,filename);
 else
  imported:=public.merge_contact_list(org,list_id,entries,request_id,update_existing,filename);
 end if;
 consent:=public.confirm_list_consent(org,(imported->>'list_id')::uuid,request_id,true,consent_source,consent_evidence,array(select distinct value->>'phone' from jsonb_array_elements(entries) order by value->>'phone'));
 return imported||jsonb_build_object('consent',consent);
end $$;
revoke all on function public.import_authorized_contact_list(uuid,text,jsonb,uuid,text,text,text,boolean,uuid,boolean) from public,anon;
grant execute on function public.import_authorized_contact_list(uuid,text,jsonb,uuid,text,text,text,boolean,uuid,boolean) to authenticated;
