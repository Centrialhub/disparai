create function public.campaign_activation_preview(org uuid,campaign uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$declare c public.campaigns;ids uuid[];begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Apenas administradores e supervisores podem ativar campanhas';end if;
 select * into c from public.campaigns where organization_id=org and id=campaign;
 if not found then raise exception 'Campanha não encontrada nesta empresa';end if;
 select array_agg(contact_id) into ids from public.campaign_recipients where organization_id=org and campaign_id=campaign;
 return public.campaign_audience_summary(org,ids)||jsonb_build_object('campaign_id',c.id,'name',c.name,'status',c.status,'scheduled_at',c.scheduled_at);
end $$;
revoke all on function public.campaign_activation_preview(uuid,uuid) from public,anon;
grant execute on function public.campaign_activation_preview(uuid,uuid) to authenticated;
create function public.activate_saved_campaign(org uuid,campaign uuid,confirmed_count integer) returns jsonb language plpgsql security definer set search_path='' as $$declare c public.campaigns;ids uuid[];summary jsonb;queued integer;begin
 if not public.has_role(org,array['admin','supervisor']) then raise exception 'Apenas administradores e supervisores podem ativar campanhas';end if;
 select * into c from public.campaigns where organization_id=org and id=campaign for update;
 if not found then raise exception 'Campanha não encontrada nesta empresa';end if;
 if c.status in ('queued','scheduled','running','completed') then return jsonb_build_object('campaign_id',c.id,'status',c.status,'queued',(select count(*) from public.message_queue where organization_id=org and campaign_id=campaign),'repeated',true);end if;
 if c.status<>'draft' then raise exception 'Somente um rascunho pode ser ativado. Atualize a lista de campanhas';end if;
 if c.scheduled_at is not null and c.scheduled_at<=now() then raise exception 'O agendamento do rascunho venceu. Edite a data ou remova o agendamento para enviar agora';end if;
 select array_agg(contact_id) into ids from public.campaign_recipients where organization_id=org and campaign_id=campaign;
 perform 1 from public.contacts ct where ct.organization_id=org and ct.id=any(ids) order by ct.id for update;
 summary:=public.campaign_audience_summary(org,ids);
 if (summary->>'authorized')::integer=0 then raise exception 'Nenhum destinatário autorizado. Registre o consentimento antes de ativar';end if;
 if confirmed_count is distinct from (summary->>'authorized')::integer then raise exception 'A autorização dos destinatários mudou. Revise e confirme novamente';end if;
 queued:=public.prepare_campaign(org,campaign);
 insert into public.audit_logs(organization_id,actor_id,action,entity_type,entity_id,metadata) values(org,auth.uid(),'campaign.saved.confirmed','campaign',campaign,summary);
 return summary||jsonb_build_object('campaign_id',campaign,'queued',queued,'status',case when c.scheduled_at is not null then 'scheduled' else 'queued' end,'scheduled_at',c.scheduled_at,'repeated',false);
end $$;
revoke all on function public.activate_saved_campaign(uuid,uuid,integer) from public,anon;
grant execute on function public.activate_saved_campaign(uuid,uuid,integer) to authenticated;
