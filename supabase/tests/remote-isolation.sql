-- Executed only in the independent Disparai project. Fixtures are rolled back.
begin;
do $checks$
declare
  user_a uuid := gen_random_uuid(); user_b uuid := gen_random_uuid();
  org_a uuid := gen_random_uuid(); org_b uuid := gen_random_uuid();
  contact_a uuid := gen_random_uuid(); contact_b uuid := gen_random_uuid();
  connection_a uuid := gen_random_uuid(); conversation_a uuid := gen_random_uuid();
  event_key text := 'readiness-' || gen_random_uuid()::text;
  found_count integer; new_version bigint;
begin
  insert into auth.users(id) values(user_a),(user_b);
  insert into public.organizations(id,name) values(org_a,'Readiness A'),(org_b,'Readiness B');
  insert into public.organization_members values(org_a,user_a,'admin'),(org_b,user_b,'admin');
  insert into public.contacts(id,organization_id,name,phone) values(contact_a,org_a,'Fixture A','+5511999990001'),(contact_b,org_b,'Fixture B','+5511999990002');
  insert into public.connections(id,organization_id,name,instance_name,status) values(connection_a,org_a,'Transactional fixture',event_key,'unverified');
  insert into public.conversations(id,organization_id,contact_id,connection_id,control) values(conversation_a,org_a,contact_a,connection_a,'ai');
  insert into public.webhook_events(organization_id,provider,external_id,payload) values(org_a,'meta',event_key,'{}');
  begin
    insert into public.webhook_events(organization_id,provider,external_id,payload) values(org_a,'meta',event_key,'{}');
    raise exception using errcode='XX001',message='Duplicate webhook was accepted';
  exception when unique_violation then null; end;

  perform set_config('request.jwt.claim.sub',user_a::text,true);
  execute 'set local role authenticated';
  select count(*) into found_count from public.contacts where id in (contact_a,contact_b);
  if found_count <> 1 or not exists(select 1 from public.contacts where id=contact_a) then raise exception 'Tenant A isolation failed'; end if;
  begin
    insert into public.contacts(organization_id,name,phone) values(org_b,'Cross-tenant fixture','+5511999990003');
    raise exception using errcode='XX001',message='Cross-tenant insert was accepted';
  exception when insufficient_privilege then null; end;
  begin
    perform public.load_integration_secret(org_a,'evolution');
    raise exception using errcode='XX001',message='Client could read integration credentials';
  exception when insufficient_privilege then null; end;
  select public.take_conversation(org_a,conversation_a,0,'human') into new_version;
  if new_version <> 1 or not exists(select 1 from public.conversations where id=conversation_a and control='human' and control_version=1) then raise exception 'Human takeover failed'; end if;
  begin
    perform public.take_conversation(org_a,conversation_a,0,'human');
    raise exception using errcode='XX001',message='Stale conversation version was accepted';
  exception when raise_exception then
    if sqlerrm not like 'Conversa alterada%' then raise; end if;
  end;

  perform set_config('request.jwt.claim.sub',user_b::text,true);
  select count(*) into found_count from public.contacts where id in (contact_a,contact_b);
  if found_count <> 1 or not exists(select 1 from public.contacts where id=contact_b) then raise exception 'Tenant B isolation failed'; end if;
  begin
    perform public.opt_out(org_a,contact_a,'Cross-tenant fixture');
    raise exception using errcode='XX001',message='Cross-tenant RPC was accepted';
  exception when raise_exception then
    if sqlerrm <> 'Sem permissão' then raise; end if;
  end;
end
$checks$;
rollback;
select 'remote_isolation_passed' as result;
