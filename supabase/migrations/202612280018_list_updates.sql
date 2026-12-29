-- Append/update imported bases without replacing membership or creating consent.
create table private.list_merge_requests (
 organization_id uuid not null references public.organizations(id) on delete cascade,id uuid not null,list_id uuid not null,
 fingerprint text not null,result jsonb not null,created_at timestamptz not null default now(),primary key(organization_id,id),
 foreign key(organization_id,list_id) references public.contact_lists(organization_id,id) on delete cascade
);
revoke all on private.list_merge_requests from public,anon,authenticated,service_role;
create index list_merge_target on private.list_merge_requests(organization_id,list_id);
create function public.merge_contact_list(org uuid,list_id uuid,entries jsonb,request_id uuid,update_existing boolean default false,filename text default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare previous private.list_merge_requests;fingerprint text;new_contacts integer;changed integer:=0;added integer;requested integer;result jsonb;begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão para atualizar listas';end if;
 if request_id is null or jsonb_typeof(entries) is distinct from 'array' or jsonb_array_length(entries) not between 1 and 5000 or octet_length(entries::text)>8388608 or coalesce(length(filename),0)>240 then raise exception 'Informe de 1 a 5.000 contatos válidos';end if;
 if exists(select 1 from jsonb_array_elements(entries) e where jsonb_typeof(e) is distinct from 'object' or coalesce(e->>'phone','') !~ '^\+[1-9][0-9]{7,14}$' or length(trim(coalesce(e->>'name',''))) not between 1 and 200 or coalesce(length(e->>'email'),0)>254 or jsonb_typeof(coalesce(e->'custom_fields','{}')) is distinct from 'object' or octet_length(coalesce(e->'custom_fields','{}')::text)>32768) then raise exception 'A atualização contém contatos inválidos';end if;
 -- Same company mutations serialize, including retries targeting another list.
 perform pg_advisory_xact_lock(hashtextextended(org::text||':list-merge',0));
 perform 1 from public.contact_lists l where l.organization_id=org and l.id=list_id for update;
 if not found then raise exception 'Lista não encontrada nesta empresa';end if;
 fingerprint:=md5(list_id::text||entries::text||coalesce(update_existing,false)::text||coalesce(filename,''));
 select * into previous from private.list_merge_requests r where r.organization_id=org and r.id=request_id;
 if found then
  if previous.fingerprint<>fingerprint then raise exception 'Esta atualização já foi concluída com outros dados. Reabra o formulário ou selecione o arquivo novamente';end if;
  return previous.result||jsonb_build_object('repeated',true);
 end if;
 select count(distinct value->>'phone') into requested from jsonb_array_elements(entries);
 select count(distinct e.value->>'phone') into added from jsonb_array_elements(entries) e where not exists(select 1 from public.contacts c join public.contact_list_members m on m.organization_id=c.organization_id and m.contact_id=c.id where c.organization_id=org and m.list_id=merge_contact_list.list_id and c.phone=e.value->>'phone');
 if added>0 and added+(select count(*) from public.contact_list_members m where m.organization_id=org and m.list_id=merge_contact_list.list_id)>5000 then raise exception 'A lista pode ter até 5.000 contatos. Divida a atualização em outra base';end if;
 insert into public.contacts(organization_id,name,phone,email,custom_fields,source)
 select org,trim(e->>'name'),e->>'phone',nullif(trim(e->>'email'),''),coalesce(e->'custom_fields','{}'),'atualização de lista'
 from (select distinct on (value->>'phone') value e from jsonb_array_elements(entries) with ordinality order by value->>'phone',ordinality) d on conflict(organization_id,phone) do nothing;
 get diagnostics new_contacts=row_count;
 if coalesce(update_existing,false) then
  with input as(select distinct on(value->>'phone') value e from jsonb_array_elements(entries) with ordinality order by value->>'phone',ordinality), changes as(
   select c.id,case when trim(e->>'name')<>c.phone then trim(e->>'name') else c.name end name,coalesce(nullif(trim(e->>'email'),''),c.email) email,c.custom_fields||coalesce(e->'custom_fields','{}') custom_fields from public.contacts c join input on c.phone=e->>'phone' where c.organization_id=org
  ) update public.contacts c set name=x.name,email=x.email,custom_fields=x.custom_fields from changes x where c.organization_id=org and c.id=x.id and (c.name is distinct from x.name or c.email is distinct from x.email or c.custom_fields is distinct from x.custom_fields);
  get diagnostics changed=row_count;
 end if;
 insert into public.contact_list_members(organization_id,list_id,contact_id)
 select org,merge_contact_list.list_id,c.id from public.contacts c join (select distinct value->>'phone' phone from jsonb_array_elements(entries)) e on c.phone=e.phone where c.organization_id=org on conflict do nothing;
 get diagnostics added=row_count;
 result:=jsonb_build_object('list_id',list_id,'created',new_contacts,'updated',changed,'added',added,'reused',requested-new_contacts-changed,'total',(select count(*) from public.contact_list_members m where m.organization_id=org and m.list_id=merge_contact_list.list_id),'repeated',false);
 insert into private.list_merge_requests(organization_id,id,list_id,fingerprint,result) values(org,request_id,list_id,fingerprint,result);
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,metadata) values(org,auth.uid(),'contacts.list.merge','contact_list',list_id,result||jsonb_build_object('update_existing',coalesce(update_existing,false),'filename',filename));
 return result;
end $$;
revoke all on function public.merge_contact_list(uuid,uuid,jsonb,uuid,boolean,text) from public,anon;
grant execute on function public.merge_contact_list(uuid,uuid,jsonb,uuid,boolean,text) to authenticated;

create or replace function public.campaign_list_contacts(org uuid,list_id uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$begin
 if not public.has_role(org) or not exists(select 1 from public.contact_lists l where l.id=list_id and l.organization_id=org) then raise exception 'Lista não encontrada nesta empresa';end if;
 if (select count(*) from public.contact_list_members m where m.organization_id=org and m.list_id=campaign_list_contacts.list_id)>5000 then raise exception 'Selecione uma lista de até 5.000 contatos';end if;
 return (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'organization_id',org,'name',c.name,'phone',c.phone,'email',c.email,'authorized',exists(select 1 from public.contact_consents cc where cc.organization_id=org and cc.contact_id=c.id and cc.revoked_at is null and cc.granted_at<=now()) and not exists(select 1 from public.opt_outs o where o.organization_id=org and o.contact_id=c.id)) order by c.name,c.id),'[]') from public.contacts c join public.contact_list_members m on m.organization_id=c.organization_id and m.contact_id=c.id where c.organization_id=org and m.list_id=campaign_list_contacts.list_id);
end $$;
