create function public.report_summary(org uuid, since timestamptz, until_time timestamptz, connection uuid default null, campaign uuid default null, agent uuid default null) returns jsonb language plpgsql stable security invoker set search_path='' as $$ declare result jsonb; begin
if not public.has_role(org,array['admin','supervisor']) then raise exception 'Relatórios disponíveis apenas para administradores e supervisores'; end if;
if since is null or until_time is null or until_time<=since or until_time-since>interval '367 days' then raise exception 'Selecione um período de até 366 dias'; end if;
with selected_conversations as (select * from public.conversations c where c.organization_id=org and (connection is null or c.connection_id=connection) and (campaign is null or c.campaign_id=campaign) and (agent is null or c.agent_id=agent)), selected_messages as (select m.* from public.messages m join selected_conversations c on c.id=m.conversation_id where m.organization_id=org and m.created_at>=since and m.created_at<until_time), selected_campaigns as (select * from public.campaigns c where c.organization_id=org and c.created_at>=since and c.created_at<until_time and (connection is null or c.connection_id=connection) and (campaign is null or c.id=campaign) and (agent is null or c.agent_id=agent)), usage as (select * from public.ai_usage_logs u where u.organization_id=org and u.created_at>=since and u.created_at<until_time and (agent is null or u.agent_id=agent) and (connection is null and campaign is null or u.conversation_id in (select id from selected_conversations)))
select jsonb_build_object(
 'campaigns',(select count(*) from selected_campaigns),
 'outbound',(select count(*) from selected_messages where direction='outbound' and status in ('sent','delivered','read')),
 'delivered',(select count(*) from selected_messages where direction='outbound' and status in ('delivered','read')),
 'read',(select count(*) from selected_messages where direction='outbound' and status='read'),
 'inbound',(select count(*) from selected_messages where direction='inbound'),
 'failed',(select count(*) from selected_messages where status='failed'),
 'human',(select count(*) from selected_conversations where control='human'),
 'ai',(select count(*) from selected_conversations where control='ai'),
 'qualified',(select count(*) from selected_conversations where commercial_status='qualified'),
 'tokens',(select coalesce(sum(input_tokens+output_tokens),0) from usage),
 'ai_cost',(select coalesce(sum(estimated_cost),0) from usage),
 'meta_cost',(select (settings->>'meta_rate')::numeric from public.organizations where id=org)*(select count(*) from selected_messages where type='template' and direction='outbound' and status in ('sent','delivered','read')),
 'campaign_results',coalesce((select jsonb_agg(to_jsonb(x)) from (select c.id,c.name,c.status,count(r.id) total,count(r.id) filter(where r.status='pending') pending,count(r.id) filter(where r.status in ('sent','delivered','read','responded')) sent,count(r.id) filter(where r.status in ('delivered','read','responded')) delivered,count(r.id) filter(where r.status='read') read,count(r.id) filter(where r.status='responded') responded,count(r.id) filter(where r.status='failed') failed,count(r.id) filter(where r.status='opted_out') opted_out from selected_campaigns c left join public.campaign_recipients r on r.organization_id=org and r.campaign_id=c.id group by c.id,c.name,c.status) x),'[]'::jsonb),
 'by_number',coalesce((select jsonb_agg(to_jsonb(x)) from (select n.id,n.name,count(m.id) messages from public.connections n left join selected_conversations c on c.connection_id=n.id left join selected_messages m on m.conversation_id=c.id where n.organization_id=org and (connection is null or n.id=connection) group by n.id,n.name) x),'[]'::jsonb),
 'by_agent',coalesce((select jsonb_agg(to_jsonb(x)) from (select a.id,a.name,count(c.id) conversations from public.ai_agents a left join selected_conversations c on c.agent_id=a.id where a.organization_id=org and (agent is null or a.id=agent) group by a.id,a.name) x),'[]'::jsonb)
) into result; return result; end $$;
revoke all on function public.report_summary(uuid,timestamptz,timestamptz,uuid,uuid,uuid) from public,anon;
grant execute on function public.report_summary(uuid,timestamptz,timestamptz,uuid,uuid,uuid) to authenticated;

create function public.add_member(org uuid, member_email text, desired text) returns void language plpgsql security definer set search_path='' as $$ declare member uuid; begin
if not public.has_role(org,array['admin']) or desired not in ('admin','supervisor','attendant') then raise exception 'Sem permissão ou perfil inválido'; end if;
select id into member from auth.users where lower(email)=lower(trim(member_email));
if member is null then raise exception 'Peça ao usuário para criar seu acesso no Disparai primeiro'; end if;
insert into public.organization_members(organization_id,user_id,role) values(org,member,desired) on conflict do nothing;
insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id) values(org,auth.uid(),'member.add','profile',member);
end $$;
revoke all on function public.add_member(uuid,text,text) from public,anon;
grant execute on function public.add_member(uuid,text,text) to authenticated;

create function public.edit_campaign(org uuid, campaign uuid, campaign_name text, scheduled timestamptz default null, agent uuid default null, rate numeric default null) returns void language plpgsql security definer set search_path='' as $$ begin
if not public.has_role(org,array['admin','supervisor']) or length(trim(campaign_name)) not between 3 and 120 or rate<0 then raise exception 'Sem permissão ou dados inválidos'; end if;
if scheduled is not null and scheduled<=now() then raise exception 'Agendamento deve ser futuro'; end if;
if agent is not null and not exists(select 1 from public.ai_agents where organization_id=org and id=agent and status='published') then raise exception 'Agente inválido'; end if;
update public.campaigns set name=trim(campaign_name),scheduled_at=scheduled,agent_id=agent,rate_per_message=rate where organization_id=org and id=campaign and status='draft';
if not found then raise exception 'Somente rascunhos podem ser editados'; end if; end $$;
create function public.delete_campaign(org uuid, campaign uuid) returns void language plpgsql security definer set search_path='' as $$ begin
if not public.has_role(org,array['admin','supervisor']) then raise exception 'Sem permissão'; end if;
perform 1 from public.campaigns where organization_id=org and id=campaign and status in ('draft','cancelled') for update;
if not found or exists(select 1 from public.message_queue where organization_id=org and campaign_id=campaign and status in ('leased','uncertain')) then raise exception 'Exclusão permitida apenas para rascunhos ou campanhas canceladas sem envios incertos'; end if;
delete from public.campaigns where organization_id=org and id=campaign;
insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id) values(org,auth.uid(),'campaign.delete','campaign',campaign); end $$;
revoke all on function public.edit_campaign(uuid,uuid,text,timestamptz,uuid,numeric),public.delete_campaign(uuid,uuid) from public,anon;
grant execute on function public.edit_campaign(uuid,uuid,text,timestamptz,uuid,numeric),public.delete_campaign(uuid,uuid) to authenticated;

alter table public.connections drop constraint connections_provider_check;
alter table public.connections add constraint connections_provider_check check(provider in ('evolution','meta'));
