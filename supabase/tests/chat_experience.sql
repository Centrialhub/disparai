begin;
create function pg_temp.check_chat(v boolean,label text) returns void language plpgsql as $$begin if v is distinct from true then raise exception 'FAIL: %',label;end if;end$$;
insert into auth.users(id) values('a5656565-5656-4565-8565-565656565656'),('a5757575-5757-4575-8575-575757575757');
insert into public.organizations(id,name) values('b5656565-5656-4565-8565-565656565656','Chat A'),('b5757575-5757-4575-8575-575757575757','Chat B');
insert into public.organization_members values('b5656565-5656-4565-8565-565656565656','a5656565-5656-4565-8565-565656565656','admin'),('b5757575-5757-4575-8575-575757575757','a5757575-5757-4575-8575-575757575757','admin');
insert into public.connections(id,organization_id,name,instance_name,status) values('c5656565-5656-4565-8565-565656565656','b5656565-5656-4565-8565-565656565656','Número chat','chat-fixture','open');
insert into public.contacts(id,organization_id,name,phone) values('d5656565-5656-4565-8565-565656565656','b5656565-5656-4565-8565-565656565656','Contato chat','+99956565656');
insert into public.conversations(id,organization_id,contact_id,connection_id,control,last_customer_message_at,unread_count) values('e5656565-5656-4565-8565-565656565656','b5656565-5656-4565-8565-565656565656','d5656565-5656-4565-8565-565656565656','c5656565-5656-4565-8565-565656565656','human',now(),3);
insert into public.messages(id,organization_id,conversation_id,external_id,direction,sender_type,content,status) values('f5656565-5656-4565-8565-565656565656','b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656','wamid.chat.original','inbound','contact','{"text":{"body":"Olá pelo chat"}}','received');
insert into public.chat_media_assets(id,organization_id,conversation_id,storage_path,filename,mime_type,kind,file_size,sha256) values('f5757575-5757-4575-8575-575757575757','b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656','b5656565-5656-4565-8565-565656565656/conversations/e5656565-5656-4565-8565-565656565656/f5757575-5757-4575-8575-575757575757.pdf','proposta.pdf','application/pdf','document',128,repeat('a',64));
set local role authenticated;select set_config('request.jwt.claim.sub','a5656565-5656-4565-8565-565656565656',true);
select pg_temp.check_chat(public.chat_capabilities('b5656565-5656-4565-8565-565656565656') @> '{"media":true,"version":1}','explicit deployed capability');
select pg_temp.check_chat(public.chat_storage_scope('b5656565-5656-4565-8565-565656565656/conversations/e5656565-5656-4565-8565-565656565656/f5757575-5757-4575-8575-575757575757.pdf'),'own storage path');
select pg_temp.check_chat(not public.chat_storage_scope('b5757575-5757-4575-8575-575757575757/conversations/e5656565-5656-4565-8565-565656565656/f5757575-5757-4575-8575-575757575757.pdf'),'foreign storage path refused');
select public.mark_conversation_read('b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656');
select pg_temp.check_chat((select unread_count=0 and last_message_preview='Olá pelo chat' from public.conversations where id='e5656565-5656-4565-8565-565656565656'),'read and preview persist');
select set_config('chat.mid',public.enqueue_chat_message('b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656',0,'a5858585-5858-4585-8585-585858585858','Segue a proposta','f5757575-5757-4575-8575-575757575757','f5656565-5656-4565-8565-565656565656')::text,true);
select pg_temp.check_chat((select type='document' and content#>>'{chat_media,filename}'='proposta.pdf' and content#>>'{context,message_id}'='wamid.chat.original' from public.messages where id=current_setting('chat.mid')::uuid),'media reply stores private asset and native context');
select pg_temp.check_chat(public.enqueue_chat_message('b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656',0,'a5858585-5858-4585-8585-585858585858','Segue a proposta','f5757575-5757-4575-8575-575757575757','f5656565-5656-4565-8565-565656565656')::text=current_setting('chat.mid'),'idempotent native message');
select public.enqueue_chat_message('b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656',0,'a5959595-5959-4595-8595-595959595959','',null,'f5656565-5656-4565-8565-565656565656','👍');
select pg_temp.check_chat((select count(*)=2 from public.outbound_jobs where organization_id='b5656565-5656-4565-8565-565656565656'),'only explicit two jobs, no duplicate');
do $$begin
 begin perform public.enqueue_chat_message('b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656',0,'a5858585-5858-4585-8585-585858585858','Outro conteúdo');raise exception 'reused content accepted';exception when raise_exception then if sqlerrm='reused content accepted' then raise;end if;end;
 begin insert into public.chat_media_assets(organization_id,conversation_id,storage_path,filename,mime_type,kind,file_size,sha256) values('b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656','invalido','x.pdf','application/pdf','document',1,repeat('b',64));raise exception 'forged metadata accepted';exception when insufficient_privilege then null;end;
end$$;
reset role;update public.conversations set last_customer_message_at=now()-interval '25 hours' where id='e5656565-5656-4565-8565-565656565656';set local role authenticated;
do $$begin
 begin perform public.enqueue_chat_message('b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656',0,gen_random_uuid(),'Fora da janela');raise exception 'closed window accepted';exception when raise_exception then if sqlerrm='closed window accepted' then raise;end if;end;
end$$;
select set_config('request.jwt.claim.sub','a5757575-5757-4575-8575-575757575757',true);
select pg_temp.check_chat((select count(*)=0 from public.chat_media_assets),'foreign media not visible');
do $$begin
 begin perform public.mark_conversation_read('b5656565-5656-4565-8565-565656565656','e5656565-5656-4565-8565-565656565656');raise exception 'foreign read accepted';exception when raise_exception then if sqlerrm='foreign read accepted' then raise;end if;end;
end$$;
rollback;
