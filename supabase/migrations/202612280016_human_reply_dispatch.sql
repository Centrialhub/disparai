-- Manual-only worker mode must never claim AI jobs or campaigns.
create or replace function public.claim_delivery(kind text) returns jsonb language plpgsql security definer set search_path='' as $$
declare q public.message_queue; j public.outbound_jobs; c public.conversations; ca public.campaigns; r public.campaign_recipients; t public.templates; ct public.contacts; co public.connections; token uuid:=gen_random_uuid(); begin
if kind not in ('campaign','reply','human_reply') then raise exception 'Delivery kind invalid'; end if;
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
 select * into j from public.outbound_jobs where status='pending' and (kind<>'human_reply' or sender_type='human') order by created_at for update skip locked limit 1;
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

