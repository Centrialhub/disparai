begin;
create function pg_temp.check_campaign_contact(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;end$$;
insert into auth.users(id) values('a2323232-2323-4232-8232-232323232323'),('a2424242-2424-4242-8242-242424242424');
insert into public.organizations(id,name) values('b2323232-2323-4232-8232-232323232323','Manual A'),('b2424242-2424-4242-8242-242424242424','Manual B');
insert into public.organization_members values('b2323232-2323-4232-8232-232323232323','a2323232-2323-4232-8232-232323232323','admin'),('b2323232-2323-4232-8232-232323232323','a2424242-2424-4242-8242-242424242424','attendant'),('b2424242-2424-4242-8242-242424242424','a2424242-2424-4242-8242-242424242424','admin');
insert into public.campaigns(id,organization_id,name,status) values('c2323232-2323-4232-8232-232323232323','b2323232-2323-4232-8232-232323232323','Rascunho A','draft'),('c2525252-2525-4252-8252-252525252525','b2323232-2323-4232-8232-232323232323','Rascunho B','draft'),('c2424242-2424-4242-8242-242424242424','b2424242-2424-4242-8242-242424242424','Outra empresa','draft');
set local role authenticated;select set_config('request.jwt.claim.sub','a2323232-2323-4232-8232-232323232323',true);
select pg_temp.check_campaign_contact(public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2323232-2323-4232-8232-232323232323','{"phone":"+99923232323"}','d2323232-2323-4232-8232-232323232323') @> '{"added":true,"authorized":false,"consent_status":"not_provided"}','phone only added to saved draft');
select pg_temp.check_campaign_contact((select name=phone from public.contacts where phone='+99923232323'),'phone fallback');
select pg_temp.check_campaign_contact((public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2323232-2323-4232-8232-232323232323','{"phone":"+99923232323"}','d2323232-2323-4232-8232-232323232323')->>'repeated')::boolean,'retry is idempotent');
select pg_temp.check_campaign_contact(public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2323232-2323-4232-8232-232323232323','{"phone":"+99923232323","name":"Não sobrescrever"}',gen_random_uuid(),'{"confirmed":true,"source":"Cadastro manual","evidence":"Autorização de WhatsApp obtida no formulário"}') @> '{"added":false,"authorized":true,"consent_status":"registered"}','existing member gains explicit consent without duplicate recipient');
select pg_temp.check_campaign_contact((select count(*)=1 from public.campaign_recipients where campaign_id='c2323232-2323-4232-8232-232323232323'),'single recipient after duplicate attempts');
select pg_temp.check_campaign_contact((select count(*)=1 from public.contact_consents where organization_id='b2323232-2323-4232-8232-232323232323' and recorded_by=auth.uid()),'attributed consent only after explicit declaration');
select public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2525252-2525-4252-8252-252525252525','{"phone":"+99923232323","name":"Outra campanha"}',gen_random_uuid());
select pg_temp.check_campaign_contact((select count(*)=1 from public.contacts where organization_id='b2323232-2323-4232-8232-232323232323'),'contact reused across drafts');
select pg_temp.check_campaign_contact((select name=phone from public.contacts where phone='+99923232323'),'shared contact data preserved');
reset role;
insert into public.opt_outs(organization_id,contact_id,reason) select organization_id,id,'Descadastrado' from public.contacts where phone='+99923232323';
set local role authenticated;
select pg_temp.check_campaign_contact(public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2525252-2525-4252-8252-252525252525','{"phone":"+99923232323"}',gen_random_uuid(),'{"confirmed":true,"source":"Cadastro manual","evidence":"Autorização informada pelo operador"}') @> '{"added":false,"authorized":false,"consent_status":"excluded"}','optout cannot be overridden');
do $$begin
 begin perform public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2323232-2323-4232-8232-232323232323','{"phone":"invalido"}',gen_random_uuid());raise exception 'invalid phone accepted';exception when raise_exception then if sqlerrm='invalid phone accepted' then raise;end if;end;
 begin perform public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2323232-2323-4232-8232-232323232323','{"phone":"+99923232324"}',gen_random_uuid(),'{"confirmed":true,"source":"Cadastro","evidence":""}');raise exception 'missing evidence accepted';exception when raise_exception then if sqlerrm='missing evidence accepted' then raise;end if;end;
 begin perform public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2424242-2424-4242-8242-242424242424','{"phone":"+99923232324"}',gen_random_uuid());raise exception 'cross company accepted';exception when raise_exception then if sqlerrm='cross company accepted' then raise;end if;end;
end$$;
select pg_temp.check_campaign_contact(not exists(select 1 from public.contacts where phone='+99923232324'),'invalid requests do not create contacts');
reset role;
do $$declare s text;begin
 foreach s in array array['queued','scheduled','running','paused','completed','cancelled'] loop
  update public.campaigns set status=s where id='c2525252-2525-4252-8252-252525252525';
  begin perform public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2525252-2525-4252-8252-252525252525','{"phone":"+99923232325"}',gen_random_uuid());raise exception 'non draft accepted';exception when raise_exception then if sqlerrm='non draft accepted' then raise;end if;end;
 end loop;
end$$;
set local role authenticated;select set_config('request.jwt.claim.sub','a2424242-2424-4242-8242-242424242424',true);
do $$begin
 begin perform public.add_campaign_contact('b2323232-2323-4232-8232-232323232323','c2323232-2323-4232-8232-232323232323','{"phone":"+99923232326"}',gen_random_uuid());raise exception 'attendant accepted';exception when raise_exception then if sqlerrm='attendant accepted' then raise;end if;end;
end$$;
reset role;
select pg_temp.check_campaign_contact((select status='draft' from public.campaigns where id='c2323232-2323-4232-8232-232323232323') and not exists(select 1 from public.message_queue where organization_id='b2323232-2323-4232-8232-232323232323'),'no activation or sends');
rollback;
