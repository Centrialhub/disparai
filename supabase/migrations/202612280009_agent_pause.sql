-- Editing a published agent cannot allow an in-flight generation to use an unpublished draft.
create function private.agent_configuration_pause() returns trigger language plpgsql security definer set search_path='' as $$ begin
if old.status='published' and (new.status<>'published' or new.configuration is distinct from old.configuration) then
 update public.conversations set control='human',human_lock=true,control_version=control_version+1,ai_pending_at=null,ai_lease_until=null where organization_id=new.organization_id and agent_id=new.id and control='ai';
 update public.outbound_jobs j set status='cancelled' from public.conversations c where j.organization_id=new.organization_id and j.conversation_id=c.id and c.agent_id=new.id and j.sender_type='ai' and j.status='pending';
end if; return new; end $$;
create trigger agent_configuration_pause after update on public.ai_agents for each row execute function private.agent_configuration_pause();
