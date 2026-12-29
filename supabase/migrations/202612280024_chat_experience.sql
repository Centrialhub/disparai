-- Private chat media and explicitly queued human replies. No automatic send is enabled.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('chat-media','chat-media',false,20971520,null) on conflict(id) do nothing;
create table public.chat_media_assets (
 id uuid primary key default gen_random_uuid(),organization_id uuid not null references public.organizations(id) on delete cascade,
 conversation_id uuid not null,storage_path text not null,filename text not null,mime_type text not null,
 kind text not null check(kind in ('image','audio','video','document')),file_size integer not null check(file_size between 1 and 20971520),sha256 text not null check(sha256 ~ '^[a-f0-9]{64}$'),
 created_by uuid references auth.users(id) on delete set null,created_at timestamptz not null default now(),
 foreign key(organization_id,conversation_id) references public.conversations(organization_id,id) on delete cascade,
 unique(organization_id,storage_path),unique(organization_id,id)
);
alter table public.chat_media_assets enable row level security;
revoke all on public.chat_media_assets from public,anon,authenticated;
grant select on public.chat_media_assets to authenticated;grant all on public.chat_media_assets to service_role;
create policy chat_assets_read on public.chat_media_assets for select to authenticated using(public.has_role(organization_id));
create function public.chat_storage_scope(path text) returns boolean language sql stable security definer set search_path='' as $$
 select path ~ '^[a-f0-9-]{36}/conversations/[a-f0-9-]{36}/[a-f0-9-]{36}\.[a-z0-9]{1,6}$' and exists(select 1 from public.conversations c where c.organization_id::text=split_part(path,'/',1) and c.id::text=split_part(path,'/',3) and public.has_role(c.organization_id));
$$;
revoke all on function public.chat_storage_scope(text) from public,anon;grant execute on function public.chat_storage_scope(text) to authenticated;
create policy chat_storage_insert on storage.objects for insert to authenticated with check(bucket_id='chat-media' and public.chat_storage_scope(name));
create policy chat_storage_read on storage.objects for select to authenticated using(bucket_id='chat-media' and public.chat_storage_scope(name));
create policy chat_storage_delete on storage.objects for delete to authenticated using(bucket_id='chat-media' and public.chat_storage_scope(name) and not exists(select 1 from public.chat_media_assets a where a.organization_id::text=split_part(name,'/',1) and a.storage_path=name));
alter table public.conversations add column last_message_preview text, add column last_message_type text,add column last_message_direction text;
create function private.chat_preview_update() returns trigger language plpgsql security definer set search_path='' as $$begin
 update public.conversations set last_message_preview=left(coalesce(case when jsonb_typeof(new.content->'text')='string' then new.content->>'text' else new.content#>>'{text,body}' end,new.content#>>'{chat_media,filename}',new.content#>>'{image,caption}',new.content#>>'{document,filename}',case new.type when 'image' then 'Imagem' when 'audio' then 'Áudio' when 'video' then 'Vídeo' when 'document' then 'Documento' when 'reaction' then 'Reação' when 'template' then 'Template oficial' else 'Mensagem' end),240),last_message_type=new.type,last_message_direction=new.direction,updated_at=greatest(updated_at,new.created_at) where organization_id=new.organization_id and id=new.conversation_id;
 return new;end $$;
revoke all on function private.chat_preview_update() from public,anon,authenticated,service_role;
create trigger chat_message_preview after insert on public.messages for each row execute function private.chat_preview_update();
create function public.chat_capabilities(org uuid) returns jsonb language plpgsql stable security invoker set search_path='' as $$begin
 if not public.has_role(org) then raise exception 'Sem permissão';end if;return '{"version":1,"media":true,"replies":true,"reactions":true}'::jsonb;end $$;
revoke all on function public.chat_capabilities(uuid) from public,anon;grant execute on function public.chat_capabilities(uuid) to authenticated;
create function public.mark_conversation_read(org uuid,conversation uuid) returns void language plpgsql security definer set search_path='' as $$begin
 if not public.has_role(org) then raise exception 'Sem permissão';end if;
 update public.conversations set unread_count=0 where organization_id=org and id=conversation;
 if not found then raise exception 'Conversa não encontrada';end if;end $$;
revoke all on function public.mark_conversation_read(uuid,uuid) from public,anon;grant execute on function public.mark_conversation_read(uuid,uuid) to authenticated;
create function public.enqueue_chat_message(org uuid,conversation uuid,expected_version bigint,dedupe uuid,text_body text default '',asset uuid default null,reply_to uuid default null,reaction_emoji text default null) returns uuid language plpgsql security definer set search_path='' as $$
declare c public.conversations;a public.chat_media_assets;target public.messages;prior public.messages;mid uuid;payload jsonb;kind text:='text';begin
 if not public.has_role(org) then raise exception 'Sem permissão';end if;
 select * into c from public.conversations where organization_id=org and id=conversation for update;
 if not found or c.control<>'human' or c.control_version<>expected_version or (c.assigned_to is not null and c.assigned_to<>auth.uid() and not public.has_role(org,array['admin','supervisor'])) then raise exception 'Assuma o atendimento e atualize a conversa antes de responder';end if;
 if c.last_customer_message_at is null or c.last_customer_message_at<now()-interval '24 hours' then raise exception 'Janela de 24 horas encerrada. Utilize um template aprovado';end if;
 if exists(select 1 from public.opt_outs where organization_id=org and contact_id=c.contact_id) then raise exception 'Contato descadastrado';end if;
 if dedupe is null or coalesce(length(text_body),0)>4096 or (asset is not null and reaction_emoji is not null) then raise exception 'Mensagem inválida';end if;
 payload:=jsonb_build_object('text',coalesce(text_body,''));
 if asset is not null then
  select * into a from public.chat_media_assets where organization_id=org and conversation_id=conversation and id=asset;
  if not found then raise exception 'Anexo não encontrado nesta conversa';end if;
  if length(coalesce(text_body,''))>1024 or (a.kind='audio' and length(coalesce(text_body,''))>0) then raise exception 'Legenda inválida para este anexo';end if;
  kind:=a.kind;payload:=payload||jsonb_build_object('chat_media',jsonb_build_object('asset_id',a.id,'filename',a.filename,'mime_type',a.mime_type,'kind',a.kind,'file_size',a.file_size));
 elsif reaction_emoji is null and length(trim(coalesce(text_body,'')))=0 then raise exception 'Digite uma mensagem';end if;
 if reply_to is not null then
  select * into target from public.messages where organization_id=org and conversation_id=conversation and id=reply_to;
  if not found or target.external_id is null or target.type='reaction' then raise exception 'Mensagem original indisponível para resposta';end if;
  payload:=payload||jsonb_build_object('context',jsonb_build_object('message_id',target.external_id,'local_id',target.id));
 end if;
 if reaction_emoji is not null then
  if reply_to is null or reaction_emoji not in ('👍','❤️','😂','😮','😢','🙏','') or target.created_at<now()-interval '30 days' then raise exception 'Reação inválida';end if;
  kind:='reaction';payload:=jsonb_build_object('reaction',jsonb_build_object('message_id',target.external_id,'emoji',reaction_emoji));
 end if;
 select * into prior from public.messages where organization_id=org and client_key=dedupe;
 if found then
  if prior.conversation_id<>conversation or prior.type<>kind or prior.content<>payload then raise exception 'Esta mensagem já foi registrada com outro conteúdo. Atualize antes de tentar novamente';end if;
  return prior.id;
 end if;
 insert into public.messages(organization_id,conversation_id,direction,sender_type,type,content,client_key) values(org,conversation,'outbound','human',kind,payload,dedupe) returning id into mid;
 insert into public.outbound_jobs(organization_id,conversation_id,message_id,control_version,sender_type) values(org,conversation,mid,c.control_version,'human');
 return mid;end $$;
revoke all on function public.enqueue_chat_message(uuid,uuid,bigint,uuid,text,uuid,uuid,text) from public,anon;
grant execute on function public.enqueue_chat_message(uuid,uuid,bigint,uuid,text,uuid,uuid,text) to authenticated;
