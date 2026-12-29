-- Exact-message fast path. Existing cron remains a recovery path; no queue is run by this migration.
create function public.claim_human_reply(org uuid,message uuid,actor uuid) returns jsonb language plpgsql security definer set search_path='' as $$
declare j public.outbound_jobs;c public.conversations;co public.connections;ct public.contacts;member_role text;token uuid:=gen_random_uuid();reason text;begin
 select role into member_role from public.organization_members where organization_id=org and user_id=actor;
 if member_role is null then raise exception 'Sem permissão para esta empresa';end if;
 select * into j from public.outbound_jobs where organization_id=org and message_id=message and sender_type='human' for update;
 if not found then raise exception 'Resposta manual não encontrada';end if;
 select * into c from public.conversations where organization_id=org and id=j.conversation_id for update;
 if c.assigned_to is not null and c.assigned_to<>actor and member_role not in ('admin','supervisor') then raise exception 'Conversa atribuída a outro atendente';end if;
 if j.status='leased' and j.lease_until<now() then
  update public.outbound_jobs set status='uncertain',error='Envio sem confirmação; não foi repetido' where id=j.id;
  update public.messages set status='uncertain' where id=message and organization_id=org and status='pending';
  return jsonb_build_object('status','uncertain');
 end if;
 if j.status<>'pending' then return jsonb_build_object('status',j.status);end if;
 if c.control<>'human' or c.control_version<>j.control_version or c.last_customer_message_at is null or c.last_customer_message_at<now()-interval '24 hours' or exists(select 1 from public.opt_outs where organization_id=org and contact_id=c.contact_id) then
  reason:='Controle, janela de atendimento ou autorização alterado';
  update public.outbound_jobs set status='cancelled',error=reason where id=j.id;
  update public.messages set status='cancelled' where id=message and organization_id=org;
  return jsonb_build_object('status','cancelled','reason',reason);
 end if;
 if c.dispatch_until>now() or exists(select 1 from public.outbound_jobs p where p.organization_id=org and p.conversation_id=c.id and p.control_version=c.control_version and p.status in ('pending','leased','uncertain') and p.id<>j.id and (p.created_at,p.id)<(j.created_at,j.id)) then
  return jsonb_build_object('status','pending','busy',true);
 end if;
 select * into co from public.connections where organization_id=org and id=c.connection_id;
 select * into ct from public.contacts where organization_id=org and id=c.contact_id;
 if co.status is distinct from 'open' or co.phone_number_id is null or ct.id is null then
  reason:='Número oficial indisponível';
  update public.outbound_jobs set status='failed',error=reason where id=j.id;
  update public.messages set status='failed' where id=message and organization_id=org;
  return jsonb_build_object('status','failed','reason',reason);
 end if;
 update public.outbound_jobs set status='leased',lease_until=now()+interval '40 seconds',dispatch_token=token where id=j.id;
 update public.conversations set dispatch_until=now()+interval '40 seconds' where id=c.id;
 return jsonb_build_object('claimed',true,'status','leased','id',j.id,'token',token,'organization_id',org,'connection_id',co.id,'phone_number_id',co.phone_number_id,'to',ct.phone,'message_id',message,'conversation_id',c.id,'content',(select content from public.messages where id=message and organization_id=org));
end $$;
revoke all on function public.claim_human_reply(uuid,uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_human_reply(uuid,uuid,uuid) to service_role;
