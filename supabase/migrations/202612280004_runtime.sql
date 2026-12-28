-- Backend-only bounded worker primitives. No automatic delivery without OUTBOUND_ENABLED.
create function public.worker_acquire() returns boolean language plpgsql security definer set search_path='' as $$ begin
update private.worker_state set lease_until=now()+interval '100 seconds' where id=1 and (lease_until is null or lease_until<now()); return found; end $$;
create function public.worker_release() returns void language sql security definer set search_path='' as $$ update private.worker_state set lease_until=null where id=1; $$;

create function public.claim_delivery(kind text) returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.message_queue; j public.outbound_jobs; c public.conversations; ca public.campaigns; r public.campaign_recipients; t public.templates; ct public.contacts; co public.connections; token uuid:=gen_random_uuid(); begin
-- Expired leases are uncertain, never automatically retried.
update public.message_queue set status='uncertain',error='Envio sem confirmação; confira no provedor antes de qualquer nova campanha' where status='leased' and lease_until<now();
update public.outbound_jobs set status='uncertain',error='Envio sem confirmação; não foi repetido' where status='leased' and lease_until<now();
if kind='campaign' then
 select mq.* into q from public.message_queue mq join public.campaigns cp on cp.id=mq.campaign_id and cp.organization_id=mq.organization_id where mq.status='pending' and mq.available_at<=now() and cp.status in ('queued','scheduled','running') and (cp.scheduled_at is null or cp.scheduled_at<=now()) order by mq.available_at,mq.id for update of mq skip locked limit 1;
 if q.id is null then return null; end if;
 select * into ca from public.campaigns where id=q.campaign_id and organization_id=q.organization_id for update;
 select * into r from public.campaign_recipients where id=q.recipient_id and organization_id=q.organization_id;
 select * into ct from public.contacts where id=r.contact_id and organization_id=q.organization_id for update;
 select * into t from public.templates where id=ca.template_id and organization_id=q.organization_id and connection_id=ca.connection_id;
 select * into co from public.connections where id=ca.connection_id and organization_id=q.organization_id;
 if ct.id is null or exists(select 1 from public.opt_outs where organization_id=q.organization_id and contact_id=ct.id) or not exists(select 1 from public.contact_consents where organization_id=q.organization_id and contact_id=ct.id and revoked_at is null and granted_at<=now()) then
  update public.message_queue set status='cancelled',error='Destinatário sem consentimento ou descadastrado' where id=q.id; update public.campaign_recipients set status='opted_out' where id=r.id; return jsonb_build_object('skipped',true);
 end if;
 if t.status is distinct from 'APPROVED' or co.status is distinct from 'open' or co.phone_number_id is null then
  update public.campaigns set status='paused' where id=ca.id; return jsonb_build_object('blocked','Número ou template não está disponível');
 end if;
 update public.message_queue set status='leased',attempts=attempts+1,lease_until=now()+interval '40 seconds',dispatch_token=token where id=q.id;
 update public.campaigns set status='running' where id=ca.id;
 return jsonb_build_object('kind',kind,'id',q.id,'token',token,'organization_id',q.organization_id,'connection_id',co.id,'phone_number_id',co.phone_number_id,'to',ct.phone,'template',to_jsonb(t),'variables',ca.variables,'campaign_id',ca.id,'contact_id',ct.id,'agent_id',ca.agent_id);
else
 select * into j from public.outbound_jobs where status='pending' order by created_at for update skip locked limit 1;
 if j.id is null then return null; end if;
 select * into c from public.conversations where id=j.conversation_id and organization_id=j.organization_id for update;
 if c.dispatch_until>now() then return null; end if;
 if c.control_version<>j.control_version or c.control<>j.sender_type or c.last_customer_message_at is null or c.last_customer_message_at<now()-interval '24 hours' or exists(select 1 from public.opt_outs where organization_id=j.organization_id and contact_id=c.contact_id) then
  update public.outbound_jobs set status='cancelled',error='Controle, janela de atendimento ou consentimento alterado' where id=j.id; update public.messages set status='cancelled' where id=j.message_id; return jsonb_build_object('skipped',true);
 end if;
 select * into ct from public.contacts where id=c.contact_id and organization_id=j.organization_id;
 select * into co from public.connections where id=c.connection_id and organization_id=j.organization_id;
 if co.status is distinct from 'open' or co.phone_number_id is null then update public.outbound_jobs set status='failed',error='Número oficial indisponível' where id=j.id; return jsonb_build_object('skipped',true); end if;
 update public.outbound_jobs set status='leased',lease_until=now()+interval '40 seconds',dispatch_token=token where id=j.id;
 update public.conversations set dispatch_until=now()+interval '40 seconds' where id=c.id;
 return jsonb_build_object('kind','reply','id',j.id,'token',token,'organization_id',j.organization_id,'connection_id',co.id,'phone_number_id',co.phone_number_id,'to',ct.phone,'message_id',j.message_id,'conversation_id',c.id,'content',(select content from public.messages where id=j.message_id));
end if; end $$;

create function public.finish_delivery(kind text, job uuid, token uuid, outcome text, external text default null, reason text default null) returns void language plpgsql security definer set search_path='' as $$
declare q public.message_queue; j public.outbound_jobs; ca public.campaigns; r public.campaign_recipients; cv uuid; mid uuid; begin
if outcome not in ('sent','failed','uncertain') or (outcome='sent' and external is null) then raise exception 'Resultado inválido'; end if;
if kind='campaign' then
 select * into q from public.message_queue where id=job and dispatch_token=token and status='leased' for update; if not found then return; end if;
 update public.message_queue set status=outcome,external_id=external,error=reason,lease_until=null where id=job;
 select * into ca from public.campaigns where id=q.campaign_id;
 select * into r from public.campaign_recipients where id=q.recipient_id;
 if outcome='sent' then
  update public.campaign_recipients set status='sent',external_message_id=external where id=r.id;
  insert into public.conversations(organization_id,contact_id,connection_id,campaign_id,agent_id,control) values(q.organization_id,r.contact_id,ca.connection_id,ca.id,ca.agent_id,case when exists(select 1 from public.ai_agents where id=ca.agent_id and status='published') then 'ai' else 'human' end) on conflict(organization_id,contact_id,connection_id) do update set campaign_id=excluded.campaign_id,agent_id=coalesce(public.conversations.agent_id,excluded.agent_id) returning id into cv;
  insert into public.messages(organization_id,conversation_id,external_id,direction,sender_type,type,content,status) values(q.organization_id,cv,external,'outbound','system','template',jsonb_build_object('template_id',ca.template_id,'campaign_id',ca.id),'sent') on conflict(organization_id,external_id) do nothing;
 elsif outcome='failed' then update public.campaign_recipients set status='failed' where id=r.id;
 end if;
 if not exists(select 1 from public.message_queue where campaign_id=ca.id and status in ('pending','leased','uncertain')) then update public.campaigns set status='completed' where id=ca.id and status='running'; end if;
else
 select * into j from public.outbound_jobs where id=job and dispatch_token=token and status='leased' for update; if not found then return; end if;
 update public.outbound_jobs set status=outcome,error=reason,lease_until=null where id=job;
 update public.messages set status=outcome,external_id=external where id=j.message_id;
 update public.conversations set dispatch_until=null,updated_at=now() where id=j.conversation_id;
end if; end $$;

create function public.ingest_whatsapp(phone_id text, event_id text, event jsonb) returns void language plpgsql security definer set search_path='' as $$
declare co public.connections; ct uuid; cv public.conversations; msg jsonb; st jsonb; incoming text; asked_human boolean; opt boolean; rule public.automation_rules; act jsonb; target uuid; agent uuid; begin
select * into co from public.connections where phone_number_id=phone_id;
if co.id is null then return; end if;
insert into public.webhook_events(organization_id,provider,external_id,payload) values(co.organization_id,'meta',event_id,event) on conflict do nothing;
if not found then return; end if;
for st in select * from jsonb_array_elements(coalesce(event->'statuses','[]')) loop
 if st->>'status' in ('sent','delivered','read','failed') then
  update public.messages set status=st->>'status' where organization_id=co.organization_id and external_id=st->>'id' and (status not in ('read','delivered') or st->>'status'='read' or (status='delivered' and st->>'status'='delivered'));
  update public.campaign_recipients set status=st->>'status' where organization_id=co.organization_id and external_message_id=st->>'id' and status<>'responded' and (status not in ('read','delivered') or st->>'status'='read' or (status='delivered' and st->>'status'='delivered'));
 end if;
end loop;
for msg in select * from jsonb_array_elements(coalesce(event->'messages','[]')) loop
 if coalesce(msg->>'from','') !~ '^[1-9][0-9]{7,14}$' or msg->>'id' is null then continue; end if;
 insert into public.contacts(organization_id,name,phone,source) values(co.organization_id,coalesce(event->'contacts'->0->'profile'->>'name',msg->>'from'),'+'||(msg->>'from'),'whatsapp') on conflict(organization_id,phone) do update set phone=excluded.phone returning id into ct;
 insert into public.conversations(organization_id,contact_id,connection_id,agent_id) values(co.organization_id,ct,co.id,(select agent_id from public.ai_agent_connections ac join public.ai_agents a on a.id=ac.agent_id and a.organization_id=ac.organization_id where ac.organization_id=co.organization_id and ac.connection_id=co.id and a.status='published' order by ac.created_at limit 1)) on conflict(organization_id,contact_id,connection_id) do nothing;
 select * into cv from public.conversations where organization_id=co.organization_id and contact_id=ct and connection_id=co.id for update;
 insert into public.messages(organization_id,conversation_id,external_id,direction,sender_type,type,content,status,created_at) values(co.organization_id,cv.id,msg->>'id','inbound','contact',coalesce(msg->>'type','unknown'),msg,'received',least(now(),coalesce(to_timestamp((msg->>'timestamp')::double precision),now()))) on conflict(organization_id,external_id) do nothing;
 if not found then continue; end if;
 incoming:=lower(trim(coalesce(msg->'text'->>'body',msg->'button'->>'text','')));
 asked_human:=incoming ~ '(atendente|humano|pessoa real|reclama)';
 opt:=incoming in ('sair','parar','cancelar','descadastrar','stop','não quero receber','nao quero receber');
 if opt then
  insert into public.opt_outs(organization_id,contact_id,reason) values(co.organization_id,ct,'Solicitação recebida pelo WhatsApp') on conflict do nothing;
  update public.contact_consents set revoked_at=now() where organization_id=co.organization_id and contact_id=ct and revoked_at is null;
  update public.message_queue mq set status='cancelled' from public.campaign_recipients cr where mq.organization_id=co.organization_id and mq.recipient_id=cr.id and cr.contact_id=ct and mq.status='pending';
 end if;
 update public.conversations set last_customer_message_at=greatest(coalesce(last_customer_message_at,'epoch'),least(now(),coalesce(to_timestamp((msg->>'timestamp')::double precision),now()))),updated_at=now(),unread_count=unread_count+1,human_lock=human_lock or asked_human or opt,control=case when asked_human or opt or control='closed' then 'human' else control end,control_version=control_version+1,ai_pending_at=case when control='ai' and not asked_human and not opt then now()+interval '3 seconds' else null end where id=cv.id returning * into cv;
 update public.outbound_jobs set status='cancelled' where conversation_id=cv.id and status='pending' and sender_type='ai';
 update public.campaign_recipients set status='responded' where organization_id=co.organization_id and contact_id=ct and campaign_id=cv.campaign_id and status in ('sent','delivered','read');
 -- Simple rules cannot issue network requests or send messages. Human and opt-out rules win.
 for rule in select * from public.automation_rules where organization_id=co.organization_id and active and (trigger='new_message' or trigger='campaign_reply' and cv.campaign_id is not null or trigger='human_requested' and asked_human or trigger='keyword' and length(coalesce(conditions->>'keyword',''))>0 and position(lower(conditions->>'keyword') in incoming)>0) order by created_at loop
  for act in select * from jsonb_array_elements(rule.actions) loop
   if act->>'type'='pause_ai' then update public.conversations set control='human',control_version=control_version+1,ai_pending_at=null where id=cv.id;
   elsif act->>'type'='activate_ai' and not asked_human and not opt then
    agent:=nullif(act->>'value','')::uuid;
    if exists(select 1 from public.ai_agents where organization_id=co.organization_id and id=agent and status='published') then update public.conversations set agent_id=agent,control='ai',control_version=control_version+1,ai_pending_at=now()+interval '3 seconds' where id=cv.id and assigned_to is null and not human_lock; end if;
   elsif act->>'type'='add_tag' then insert into public.contact_tags(organization_id,contact_id,tag_id) select co.organization_id,ct,id from public.tags where organization_id=co.organization_id and id=nullif(act->>'value','')::uuid on conflict do nothing;
   elsif act->>'type'='assign' then update public.conversations set assigned_to=m.user_id,control='human',control_version=control_version+1,ai_pending_at=null from public.organization_members m where public.conversations.id=cv.id and m.organization_id=co.organization_id and m.user_id=nullif(act->>'value','')::uuid;
   elsif act->>'type'='set_status' and act->>'value' in ('new','qualified','won','lost') then update public.conversations set commercial_status=act->>'value' where id=cv.id;
   end if;
  end loop;
  insert into public.audit_logs(organization_id,action,entity_type,entity_id) values(co.organization_id,'automation.executed','automation',rule.id);
 end loop;
end loop;
update public.webhook_events set processed_at=now() where organization_id=co.organization_id and provider='meta' and external_id=event_id;
end $$;

create function public.claim_ai() returns jsonb language plpgsql security definer set search_path='' as $$ declare c public.conversations; a public.ai_agents; begin
select cv.* into c from public.conversations cv join public.ai_agents ag on ag.id=cv.agent_id and ag.organization_id=cv.organization_id where cv.control='ai' and ag.status='published' and cv.ai_pending_at<=now() and (cv.ai_lease_until is null or cv.ai_lease_until<now()) and not exists(select 1 from public.outbound_jobs where conversation_id=cv.id and status in ('pending','leased','uncertain')) order by cv.ai_pending_at for update of cv skip locked limit 1;
if c.id is null then return null; end if;
select * into a from public.ai_agents where id=c.agent_id;
if exists(select 1 from public.opt_outs where organization_id=c.organization_id and contact_id=c.contact_id) or c.last_customer_message_at<now()-interval '24 hours' or (select count(*) from public.messages where conversation_id=c.id and sender_type='ai')>=coalesce((a.configuration->>'max_replies')::integer,20) then
 update public.conversations set control='human',control_version=control_version+1,ai_pending_at=null where id=c.id; return null;
end if;
update public.conversations set ai_lease_until=now()+interval '45 seconds',ai_pending_at=null where id=c.id;
return to_jsonb(c); end $$;

create function public.complete_ai(org uuid, conversation uuid, expected_version bigint, response text, handoff boolean default false) returns boolean language plpgsql security definer set search_path='' as $$ declare c public.conversations; m uuid; begin
select * into c from public.conversations where organization_id=org and id=conversation for update;
if c.id is null or c.control<>'ai' or c.control_version<>expected_version or (c.ai_lease_until is null or c.ai_lease_until<now()) then return false; end if;
if handoff or response is null or length(response)>4096 then update public.conversations set control='human',control_version=control_version+1,ai_pending_at=null,ai_lease_until=null where id=conversation; return false; end if;
insert into public.messages(organization_id,conversation_id,direction,sender_type,content) values(org,conversation,'outbound','ai',jsonb_build_object('text',response)) returning id into m;
insert into public.outbound_jobs(organization_id,conversation_id,message_id,control_version,sender_type) values(org,conversation,m,expected_version,'ai');
update public.conversations set ai_lease_until=null where id=conversation; return true; end $$;

revoke all on function public.worker_acquire(),public.worker_release(),public.claim_delivery(text),public.finish_delivery(text,uuid,uuid,text,text,text),public.ingest_whatsapp(text,text,jsonb),public.claim_ai(),public.complete_ai(uuid,uuid,bigint,text,boolean) from public,anon,authenticated;
grant execute on function public.worker_acquire(),public.worker_release(),public.claim_delivery(text),public.finish_delivery(text,uuid,uuid,text,text,text),public.ingest_whatsapp(text,text,jsonb),public.claim_ai(),public.complete_ai(uuid,uuid,bigint,text,boolean) to service_role;

create function public.reserve_ai_budget(org uuid, agent uuid, conversation uuid, model_name text, reservation numeric) returns uuid language plpgsql security definer set search_path='' as $$ declare a public.ai_agents; used numeric; result uuid; begin
select * into a from public.ai_agents where organization_id=org and id=agent for update;
select coalesce(sum(estimated_cost),0) into used from public.ai_usage_logs where organization_id=org and agent_id=agent;
if a.id is null or reservation<=0 or a.budget<=0 or used+reservation>a.budget then raise exception 'Orçamento de IA insuficiente'; end if;
insert into public.ai_usage_logs(organization_id,agent_id,conversation_id,provider,model,estimated_cost) values(org,agent,conversation,'openai',model_name,reservation) returning id into result;
return result; end $$;
create function public.search_knowledge(org uuid, query_text text, base_ids uuid[] default '{}') returns jsonb language sql stable security definer set search_path='' as $$
select coalesce(jsonb_agg(to_jsonb(found)),'[]'::jsonb) from (
 select d.id document_id,d.name,k.content from public.knowledge_chunks k join public.knowledge_documents d on d.organization_id=k.organization_id and d.id=k.document_id join public.knowledge_bases b on b.organization_id=d.organization_id and b.id=d.base_id
 where k.organization_id=org and d.active and b.active and d.status='ready' and (cardinality(base_ids)=0 or d.base_id=any(base_ids)) and k.search_vector @@ websearch_to_tsquery('portuguese',left(query_text,1000))
 order by ts_rank(k.search_vector,websearch_to_tsquery('portuguese',left(query_text,1000))) desc limit 6
) found; $$;
revoke all on function public.reserve_ai_budget(uuid,uuid,uuid,text,numeric),public.search_knowledge(uuid,text,uuid[]) from public,anon,authenticated;
grant execute on function public.reserve_ai_budget(uuid,uuid,uuid,text,numeric),public.search_knowledge(uuid,text,uuid[]) to service_role;
