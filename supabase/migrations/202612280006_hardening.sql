-- Audit hardening: lifecycle completion and privacy export/erasure.
create or replace function public.set_campaign_state(org uuid, campaign uuid, desired text) returns void language plpgsql security definer set search_path='' as $$ declare current_status text; begin
if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão'; end if;
select status into current_status from public.campaigns where organization_id=org and id=campaign for update;
if current_status is null or not ((desired='paused' and current_status in ('queued','scheduled','running')) or (desired='queued' and current_status='paused') or (desired='cancelled' and current_status in ('draft','queued','scheduled','paused','running'))) then raise exception 'Transição inválida'; end if;
update public.campaigns set status=desired where organization_id=org and id=campaign;
if desired='cancelled' then update public.message_queue set status='cancelled' where organization_id=org and campaign_id=campaign and status='pending'; end if;
insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id) values(org,auth.uid(),'campaign.'||desired,'campaign',campaign);
end $$;

create function private.outbox_status() returns trigger language plpgsql security definer set search_path='' as $$ begin
if new.status in ('cancelled','failed','uncertain') then update public.messages set status=new.status where organization_id=new.organization_id and id=new.message_id and status not in ('sent','delivered','read'); end if; return new; end $$;
create trigger outbox_status after update of status on public.outbound_jobs for each row execute function private.outbox_status();
create function private.queue_completion() returns trigger language plpgsql security definer set search_path='' as $$ begin
if new.status in ('sent','failed','cancelled') and not exists(select 1 from public.message_queue where campaign_id=new.campaign_id and organization_id=new.organization_id and status in ('pending','leased','uncertain')) then update public.campaigns set status='completed' where id=new.campaign_id and organization_id=new.organization_id and status in ('queued','scheduled','running'); end if; return new; end $$;
create trigger queue_completion after update of status on public.message_queue for each row execute function private.queue_completion();

create or replace function public.erase_contact(org uuid, contact uuid) returns void language plpgsql security definer set search_path='' as $$ declare phone_text text; begin
if not public.has_role(org,array['admin']) then raise exception 'Apenas administradores podem excluir dados pessoais'; end if;
select phone into phone_text from public.contacts where organization_id=org and id=contact for update;
if not found then raise exception 'Contato não encontrado'; end if;
if exists(select 1 from public.message_queue q join public.campaign_recipients r on r.id=q.recipient_id and r.organization_id=q.organization_id where r.organization_id=org and r.contact_id=contact and q.status in ('leased','uncertain')) or exists(select 1 from public.outbound_jobs j join public.conversations c on c.id=j.conversation_id and c.organization_id=j.organization_id where c.organization_id=org and c.contact_id=contact and j.status in ('leased','uncertain')) then raise exception 'Resolva envios em andamento ou incertos antes de excluir'; end if;
delete from public.webhook_events where organization_id=org and (exists(select 1 from jsonb_array_elements(coalesce(payload->'messages','[]')) m where m->>'from'=replace(phone_text,'+','')) or exists(select 1 from jsonb_array_elements(coalesce(payload->'contacts','[]')) c where c->>'wa_id'=replace(phone_text,'+','')));
delete from public.contacts where organization_id=org and id=contact;
end $$;

create function public.export_contact(org uuid, contact uuid) returns jsonb language plpgsql security definer set search_path='' as $$ declare result jsonb; begin
if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão para exportar histórico completo'; end if;
if not exists(select 1 from public.contacts where organization_id=org and id=contact) then raise exception 'Contato não encontrado'; end if;
select jsonb_build_object('contact',(select to_jsonb(c) from public.contacts c where organization_id=org and id=contact),'consents',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.contact_consents c where organization_id=org and contact_id=contact),'opt_outs',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.opt_outs c where organization_id=org and contact_id=contact),'campaigns',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.campaign_recipients c where organization_id=org and contact_id=contact),'conversations',(select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.conversations c where organization_id=org and contact_id=contact),'messages',(select coalesce(jsonb_agg(to_jsonb(m)),'[]') from public.messages m join public.conversations c on c.id=m.conversation_id and c.organization_id=m.organization_id where c.organization_id=org and c.contact_id=contact)) into result;
insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id) values(org,auth.uid(),'contact.export','contact',contact);
return result; end $$;
revoke all on function public.export_contact(uuid,uuid) from public,anon;
grant execute on function public.export_contact(uuid,uuid) to authenticated;

-- Public membership check returns only the authenticated caller's effective role.
create function public.my_role(org uuid) returns text language sql stable security definer set search_path='' as $$select case when exists(select 1 from private.platform_admins where user_id=auth.uid()) then 'admin' else (select role from public.organization_members where organization_id=org and user_id=auth.uid()) end;$$;
revoke all on function public.my_role(uuid) from public,anon;
grant execute on function public.my_role(uuid) to authenticated;
alter table public.campaign_recipients drop constraint campaign_recipients_status_check;
alter table public.campaign_recipients add constraint campaign_recipients_status_check check(status in ('pending','sent','delivered','read','responded','failed','opted_out','cancelled'));
create or replace function private.queue_completion() returns trigger language plpgsql security definer set search_path='' as $$ begin
if new.status in ('cancelled','failed') then update public.campaign_recipients r set status=case when exists(select 1 from public.opt_outs where organization_id=r.organization_id and contact_id=r.contact_id) then 'opted_out' when new.status='cancelled' then 'cancelled' else 'failed' end where r.organization_id=new.organization_id and r.id=new.recipient_id and r.status='pending'; end if;
if new.status in ('sent','failed','cancelled') and not exists(select 1 from public.message_queue where campaign_id=new.campaign_id and organization_id=new.organization_id and status in ('pending','leased','uncertain')) then update public.campaigns set status='completed' where id=new.campaign_id and organization_id=new.organization_id and status in ('queued','scheduled','running'); end if; return new; end $$;

create or replace function public.ingest_whatsapp(phone_id text, event_id text, event jsonb) returns void language plpgsql security definer set search_path='' as $$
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
   if act->>'type'='pause_ai' then update public.conversations set control='human',human_lock=true,control_version=control_version+1,ai_pending_at=null where id=cv.id;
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

