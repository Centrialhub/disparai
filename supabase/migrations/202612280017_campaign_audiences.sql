-- Imported bases are atomic, idempotent and scoped to an organization.
alter table public.contact_lists add column import_key uuid,add column import_fingerprint text,add column source_filename text;
create unique index contact_list_import_once on public.contact_lists(organization_id,import_key) where import_key is not null;
alter table public.campaigns add column audience_list_id uuid;
alter table public.campaigns add constraint campaign_audience_scope foreign key(organization_id,audience_list_id) references public.contact_lists(organization_id,id) on delete restrict;
create index campaigns_audience on public.campaigns(organization_id,audience_list_id);

create function public.import_contact_list(org uuid,list_name text,entries jsonb,import_id uuid,filename text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare result uuid;fingerprint text;previous text;created integer;total integer;begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão para importar listas';end if;
 if import_id is null or length(trim(list_name)) not between 3 and 120 or coalesce(length(filename),0)>240 or jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) not between 1 and 5000 or octet_length(entries::text)>8388608 then raise exception 'Informe nome da lista e até 5.000 contatos válidos';end if;
 if exists(select 1 from jsonb_array_elements(entries) e where jsonb_typeof(e) is distinct from 'object' or coalesce(e->>'phone','') !~ '^\+[1-9][0-9]{7,14}$' or length(trim(coalesce(e->>'name',''))) not between 1 and 200 or coalesce(length(e->>'email'),0)>254 or jsonb_typeof(coalesce(e->'custom_fields','{}')) is distinct from 'object' or octet_length(coalesce(e->'custom_fields','{}')::text)>32768) then raise exception 'A lista contém contatos inválidos';end if;
 fingerprint:=md5(entries::text||trim(list_name)||coalesce(filename,''));
 perform pg_advisory_xact_lock(hashtextextended(org::text||import_id::text,0));
 select id,import_fingerprint into result,previous from public.contact_lists where organization_id=org and import_key=import_id;
 if result is not null then
  if previous<>fingerprint then raise exception 'Esta importação já foi concluída com outros dados. Selecione o arquivo novamente';end if;
  return jsonb_build_object('list_id',result,'repeated',true);
 end if;
 if exists(select 1 from public.contact_lists where organization_id=org and name=trim(list_name)) then raise exception 'Já existe uma lista com esse nome. Escolha outro nome ou utilize a lista salva';end if;
 insert into public.contact_lists(organization_id,name,import_key,import_fingerprint,source_filename) values(org,trim(list_name),import_id,fingerprint,filename) returning id into result;
 insert into public.contacts(organization_id,name,phone,email,custom_fields,source)
 select org,trim(e->>'name'),e->>'phone',nullif(trim(e->>'email'),''),coalesce(e->'custom_fields','{}'),'lista importada' from (select distinct on (value->>'phone') value e from jsonb_array_elements(entries)) d on conflict(organization_id,phone) do nothing;
 get diagnostics created=row_count;
 insert into public.contact_list_members(organization_id,list_id,contact_id) select org,result,c.id from public.contacts c join (select distinct value->>'phone' phone from jsonb_array_elements(entries)) e on c.phone=e.phone where c.organization_id=org on conflict do nothing;
 get diagnostics total=row_count;
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,metadata) values(org,auth.uid(),'contacts.list.import','contact_list',result,jsonb_build_object('contacts',total,'created',created,'reused',total-created));
 return jsonb_build_object('list_id',result,'created',created,'reused',total-created,'total',total,'repeated',false);
end $$;
revoke all on function public.import_contact_list(uuid,text,jsonb,uuid,text) from public,anon;
grant execute on function public.import_contact_list(uuid,text,jsonb,uuid,text) to authenticated;

create function public.campaign_list_contacts(org uuid,list_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if not public.has_role(org) or not exists(select 1 from public.contact_lists l where l.id=list_id and l.organization_id=org) then raise exception 'Lista não encontrada nesta empresa';end if;
 if (select count(*) from public.contact_list_members m where m.organization_id=org and m.list_id=campaign_list_contacts.list_id)>5000 then raise exception 'Selecione uma lista de até 5.000 contatos';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'organization_id',org,'name',c.name,'phone',c.phone,'authorized',exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is null and cc.granted_at<=now()) and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id)) order by c.name,c.id),'[]') from public.contacts c join public.contact_list_members m on m.organization_id=c.organization_id and m.contact_id=c.id where c.organization_id=org and m.list_id=campaign_list_contacts.list_id);
end $$;
revoke all on function public.campaign_list_contacts(uuid,uuid) from public,anon;
grant execute on function public.campaign_list_contacts(uuid,uuid) to authenticated;

create function public.contact_audiences(org uuid,kind text) returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if not public.has_role(org) or kind not in ('campaigns','lists') then raise exception 'Sem permissão ou agrupamento inválido';end if;
 if kind='campaigns' then return (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id),'[]') from (select c.id,c.name,c.created_at,c.status,(select count(*) from public.campaign_recipients r where r.organization_id=org and r.campaign_id=c.id) total from public.campaigns c where c.organization_id=org) a);
 else return (select coalesce(jsonb_agg(to_jsonb(a) order by a.created_at desc,a.id),'[]') from (select l.id,l.name,l.created_at,l.source_filename,(select count(*) from public.contact_list_members m where m.organization_id=org and m.list_id=l.id) total from public.contact_lists l where l.organization_id=org) a);end if;
end $$;
revoke all on function public.contact_audiences(uuid,text) from public,anon;
grant execute on function public.contact_audiences(uuid,text) to authenticated;

create function public.audience_contacts(org uuid,kind text,audience uuid,query_text text default '',page_number integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$declare total integer;items jsonb;begin
 if not public.has_role(org) or kind not in ('campaigns','lists') or page_number not between 0 and 100000 or length(query_text)>200 then raise exception 'Consulta inválida';end if;
 if (kind='campaigns' and not exists(select 1 from public.campaigns where organization_id=org and id=audience)) or (kind='lists' and not exists(select 1 from public.contact_lists where organization_id=org and id=audience)) then raise exception 'Base não encontrada nesta empresa';end if;
 select count(*) into total from public.contacts c where c.organization_id=org and position(lower(query_text) in lower(c.name||' '||c.phone||' '||coalesce(c.email,'')))>0 and ((kind='campaigns' and exists(select 1 from public.campaign_recipients r where r.organization_id=org and r.campaign_id=audience and r.contact_id=c.id)) or (kind='lists' and exists(select 1 from public.contact_list_members m where m.organization_id=org and m.list_id=audience and m.contact_id=c.id)));
 select coalesce(jsonb_agg(to_jsonb(a) order by a.name,a.id),'[]') into items from (select c.* from public.contacts c where c.organization_id=org and position(lower(query_text) in lower(c.name||' '||c.phone||' '||coalesce(c.email,'')))>0 and ((kind='campaigns' and exists(select 1 from public.campaign_recipients r where r.organization_id=org and r.campaign_id=audience and r.contact_id=c.id)) or (kind='lists' and exists(select 1 from public.contact_list_members m where m.organization_id=org and m.list_id=audience and m.contact_id=c.id))) order by c.name,c.id limit 100 offset page_number*100) a;
 return jsonb_build_object('total',total,'rows',items);
end $$;
revoke all on function public.audience_contacts(uuid,text,uuid,text,integer) from public,anon;
grant execute on function public.audience_contacts(uuid,text,uuid,text,integer) to authenticated;

drop function public.save_campaign(uuid,text,uuid,uuid,uuid[],jsonb,timestamptz,uuid);
create or replace function public.save_campaign(org uuid, campaign_name text, connection uuid, template uuid, contacts uuid[], variables_data jsonb default '{}', scheduled timestamptz default null, agent uuid default null, audience_list uuid default null) returns uuid language plpgsql security definer set search_path='' as $$ declare c uuid; begin
if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão'; end if;
if length(trim(campaign_name)) not between 3 and 120 or coalesce(cardinality(contacts),0) not between 1 and 5000 then raise exception 'Informe nome e até 5000 destinatários'; end if;
if not exists(select 1 from public.templates where organization_id=org and id=template and connection_id=connection and status='APPROVED') then raise exception 'Template aprovado e conexão compatível necessários'; end if;
if exists(select 1 from unnest(contacts) x where not exists(select 1 from public.contacts c where c.id=x and c.organization_id=org)) then raise exception 'Contato inválido'; end if;
if scheduled is not null and scheduled<=now() then raise exception 'Agendamento deve ser futuro'; end if;
if agent is not null and not exists(select 1 from public.ai_agents where organization_id=org and id=agent and status='published') then raise exception 'Selecione um agente publicado'; end if;
if audience_list is not null and (not exists(select 1 from public.contact_lists where organization_id=org and id=audience_list) or exists(select 1 from unnest(contacts) x where not exists(select 1 from public.contact_list_members m where m.organization_id=org and m.list_id=audience_list and m.contact_id=x))) then raise exception 'A base da campanha não corresponde aos contatos selecionados';end if;
insert into public.campaigns(organization_id,name,connection_id,template_id,agent_id,variables,scheduled_at,created_by,audience_list_id) values(org,trim(campaign_name),connection,template,agent,variables_data,scheduled,auth.uid(),audience_list) returning id into c;
insert into public.campaign_recipients(organization_id,campaign_id,contact_id) select org,c,x from (select distinct unnest(contacts) x) a;
insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id) values(org,auth.uid(),'campaign.draft','campaign',c);
update public.campaigns set rate_per_message=(select (settings->>'meta_rate')::numeric from public.organizations where id=org) where id=c;
return c; end $$;

revoke all on function public.save_campaign(uuid,text,uuid,uuid,uuid[],jsonb,timestamptz,uuid,uuid) from public,anon;
grant execute on function public.save_campaign(uuid,text,uuid,uuid,uuid[],jsonb,timestamptz,uuid,uuid) to authenticated;
