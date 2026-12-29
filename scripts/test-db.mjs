import { readFileSync } from "node:fs";
// Isolated disposable PostgreSQL only; never reads DATABASE_URL or Supabase credentials.
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { buildSetupSql } from "./bundle-db.mjs";
import assert from "node:assert/strict";
import pg from "pg";
const name = "disparai-test-" + randomUUID().slice(0, 8);
const dockerArgs = ["--host=unix:///var/run/docker.sock"];
const dockerEnv = { ...process.env };
for (const key of [
  "DOCKER_HOST",
  "DOCKER_CONTEXT",
  "DOCKER_TLS",
  "DOCKER_TLS_VERIFY",
  "DOCKER_CERT_PATH",
])
  delete dockerEnv[key];
const docker = (...args) =>
  execFileSync("docker", [...dockerArgs, ...args], {
    encoding: "utf8",
    env: dockerEnv,
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
let count = 0;
const ok = (name, fn) => {
  fn();
  count++;
  console.log("PASS", name);
};
let admin;
let a;
let b;
try {
  docker(
    "run",
    "--rm",
    "--name",
    name,
    "-e",
    "POSTGRES_HOST_AUTH_METHOD=trust",
    "-e",
    "POSTGRES_DB=disparai_test",
    "-p",
    "127.0.0.1::5432",
    "-d",
    "postgres:17-alpine",
  );
  const port = Number(docker("port", name, "5432/tcp").split(":").at(-1));
  const options = {
    host: "127.0.0.1",
    port,
    user: "postgres",
    database: "disparai_test",
  };
  for (let n = 0; n < 60; n++) {
    try {
      docker("exec", name, "pg_isready", "-h", "127.0.0.1", "-U", "postgres");
      break;
    } catch {
      if (n === 59) throw new Error("PostgreSQL did not become ready");
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  admin = new pg.Client(options);
  await admin.connect();
  await admin.query(
    `create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls; create schema auth; create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema public,auth to anon,authenticated,service_role;grant execute on function auth.uid() to authenticated,service_role; create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select,insert,delete on storage.objects to authenticated;create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;`,
  );
  await admin.query(buildSetupSql());
  ok("migrations executam em PostgreSQL 17", () => {});
  const ids = Object.fromEntries(
    [
      "u1",
      "u2",
      "attendant",
      "outsider",
      "org1",
      "org2",
      "c1",
      "c2",
      "conn1",
      "conn2",
      "t1",
      "t2",
      "conversation",
    ].map((k) => [k, randomUUID()]),
  );
  await admin.query("insert into auth.users(id) select unnest($1::uuid[])", [
    [ids.u1, ids.u2, ids.attendant, ids.outsider],
  ]);
  await admin.query(
    "insert into organizations(id,name) values($1,'Empresa 1'),($2,'Empresa 2')",
    [ids.org1, ids.org2],
  );
  await admin.query(
    "insert into organization_members values($1,$2,'admin'),($3,$4,'admin'),($1,$5,'attendant')",
    [ids.org1, ids.u1, ids.org2, ids.u2, ids.attendant],
  );
  await admin.query(
    "insert into contacts(id,organization_id,name,phone) values($1,$2,'Ana','+5511999999999'),($3,$4,'Bia','+5511888888888')",
    [ids.c1, ids.org1, ids.c2, ids.org2],
  );
  await admin.query(
    "insert into connections(id,organization_id,name,instance_name,status) values($1,$2,'Oficial 1','oficial1','open'),($3,$4,'Oficial 2','oficial2','open')",
    [ids.conn1, ids.org1, ids.conn2, ids.org2],
  );
  await admin.query(
    "insert into templates(id,organization_id,connection_id,name,category,status) values($1,$2,$3,'aprovado','MARKETING','APPROVED'),($4,$5,$6,'outro','UTILITY','APPROVED')",
    [ids.t1, ids.org1, ids.conn1, ids.t2, ids.org2, ids.conn2],
  );
  a = new pg.Client(options);
  b = new pg.Client(options);
  await a.connect();
  await b.connect();
  async function login(client, user, role = "authenticated") {
    await client.query(`set role ${role}`);
    await client.query("select set_config('request.jwt.claim.sub',$1,false)", [
      user,
    ]);
  }
  await login(a, ids.u1);
  await login(b, ids.u2);
  const r1 = await a.query("select * from contacts");
  ok("RLS: empresa 1 lê apenas seus contatos", () =>
    assert.deepEqual(
      r1.rows.map((r) => r.id),
      [ids.c1],
    ),
  );
  const r2 = await b.query("select * from contacts");
  ok("RLS: empresa 2 lê apenas seus contatos", () =>
    assert.deepEqual(
      r2.rows.map((r) => r.id),
      [ids.c2],
    ),
  );
  const r3 = await a.query(
    "update contacts set name='Invadido' where id=$1 returning id",
    [ids.c2],
  );
  ok("RLS: update cruzado não afeta linhas", () =>
    assert.equal(r3.rowCount, 0),
  );
  await assert.rejects(
    a.query(
      "insert into contacts(organization_id,name,phone) values($1,'Intruso','+5511777777777')",
      [ids.org2],
    ),
  );
  ok("RLS: insert cruzado negado", () => {});
  await assert.rejects(
    a.query("update organization_members set role='admin' where user_id=$1", [
      ids.attendant,
    ]),
  );
  ok("membro não eleva permissões pelo cliente", () => {});
  await assert.rejects(
    a.query(
      "insert into templates(organization_id,connection_id,name,category,status) values($1,$2,'fake','MARKETING','APPROVED')",
      [ids.org1, ids.conn1],
    ),
  );
  ok("cliente não simula aprovação de template", () => {});
  await assert.rejects(
    a.query("select load_integration_secret($1,'evolution')", [ids.org1]),
  );
  ok("credenciais privadas inacessíveis para authenticated", () => {});
  await assert.rejects(
    a.query("select * from private.integration_credentials"),
  );
  ok("schema privado bloqueado", () => {});
  await login(b, ids.attendant);
  await assert.rejects(
    b.query(
      "insert into contacts(organization_id,name,phone) values($1,'Novo','+5511777777777')",
      [ids.org1],
    ),
  );
  ok("atendente não altera base de campanhas", () => {});
  await login(b, ids.outsider);
  const none = await b.query("select * from contacts");
  ok("usuário sem empresa não lê contatos", () =>
    assert.equal(none.rowCount, 0),
  );
  await login(b, ids.u2, "anon");
  await assert.rejects(b.query("select * from contacts"));
  ok("anon não lê dados pessoais", () => {});
  await assert.rejects(
    a.query("select save_campaign($1,'Cruzada',$2,$3,$4::uuid[])", [
      ids.org1,
      ids.conn1,
      ids.t1,
      [ids.c2],
    ]),
  );
  ok("RPC rejeita destinatário de outra empresa", () => {});
  await assert.rejects(
    a.query("select save_campaign($1,'Cruzada',$2,$3,$4::uuid[])", [
      ids.org1,
      ids.conn1,
      ids.t2,
      [ids.c1],
    ]),
  );
  ok("RPC rejeita template de outra empresa", () => {});
  const saved = await a.query(
    "select save_campaign($1,'Campanha real',$2,$3,$4::uuid[]) id",
    [ids.org1, ids.conn1, ids.t1, [ids.c1, ids.c1]],
  );
  const campaign = saved.rows[0].id;
  const recipients = await a.query(
    "select * from campaign_recipients where campaign_id=$1",
    [campaign],
  );
  ok("destinatários duplicados são deduplicados na transação", () =>
    assert.equal(recipients.rowCount, 1),
  );
  await assert.rejects(
    a.query("select prepare_campaign($1,$2)", [ids.org1, campaign]),
  );
  ok("fila não aceita contato sem consentimento", () => {});
  await a.query(
    "select record_consent($1,$2,'formulário','evidência verificável',now())",
    [ids.org1, ids.c1],
  );
  await login(b, ids.u1);
  const queue = await Promise.allSettled([
    a.query("select prepare_campaign($1,$2)", [ids.org1, campaign]),
    b.query("select prepare_campaign($1,$2)", [ids.org1, campaign]),
  ]);
  ok("concorrência real: apenas uma preparação da campanha vence", () =>
    assert.equal(queue.filter((r) => r.status === "fulfilled").length, 1),
  );
  const qr = await admin.query(
    "select * from message_queue where campaign_id=$1",
    [campaign],
  );
  ok("idempotência: apenas um item persistido na fila", () =>
    assert.equal(qr.rowCount, 1),
  );
  await a.query("select set_campaign_state($1,$2,'paused')", [
    ids.org1,
    campaign,
  ]);
  const paused = await a.query("select status from campaigns where id=$1", [
    campaign,
  ]);
  ok("pausa persistida", () => assert.equal(paused.rows[0].status, "paused"));
  await a.query("select set_campaign_state($1,$2,'queued')", [
    ids.org1,
    campaign,
  ]);
  await a.query("select opt_out($1,$2,'pedido do cliente')", [
    ids.org1,
    ids.c1,
  ]);
  const cancelled = await admin.query(
    "select status from message_queue where campaign_id=$1",
    [campaign],
  );
  ok("descadastro cancela pendências", () =>
    assert.equal(cancelled.rows[0].status, "cancelled"),
  );
  await a.query("select opt_out($1,$2,'webhook repetido')", [ids.org1, ids.c1]);
  const oo = await admin.query("select * from opt_outs where contact_id=$1", [
    ids.c1,
  ]);
  ok("descadastro idempotente", () => assert.equal(oo.rowCount, 1));
  await admin.query(
    "insert into webhook_events(organization_id,provider,external_id,payload) values($1,'meta','evento-1','{}')",
    [ids.org1],
  );
  await assert.rejects(
    admin.query(
      "insert into webhook_events(organization_id,provider,external_id,payload) values($1,'meta','evento-1','{}')",
      [ids.org1],
    ),
  );
  ok("webhook duplicado rejeitado por restrição única", () => {});
  await assert.rejects(
    admin.query(
      "insert into contact_tags(organization_id,contact_id,tag_id) values($1,$2,$3)",
      [ids.org2, ids.c1, randomUUID()],
    ),
  );
  ok("foreign keys compostas bloqueiam relações entre empresas", () => {});
  await admin.query(
    "insert into conversations(id,organization_id,contact_id,connection_id,control) values($1,$2,$3,$4,'ai')",
    [ids.conversation, ids.org1, ids.c1, ids.conn1],
  );
  const takeover = await Promise.allSettled([
    a.query("select take_conversation($1,$2,0,'human')", [
      ids.org1,
      ids.conversation,
    ]),
    b.query("select take_conversation($1,$2,0,'human')", [
      ids.org1,
      ids.conversation,
    ]),
  ]);
  ok("concorrência real: um único atendente assume a versão da conversa", () =>
    assert.equal(takeover.filter((r) => r.status === "fulfilled").length, 1),
  );
  const human = await admin.query(
    "select control,control_version from conversations where id=$1",
    [ids.conversation],
  );
  ok("transferência humana pausa IA e incrementa versão", () => {
    assert.equal(human.rows[0].control, "human");
    assert.equal(human.rows[0].control_version, "1");
  });
  await assert.rejects(
    a.query("select take_conversation($1,$2,1,'ai')", [
      ids.org1,
      ids.conversation,
    ]),
  );
  ok("cliente não reativa IA por transferência indevida", () => {});
  await login(b, ids.u2);
  await assert.rejects(
    b.query("select take_conversation($1,$2,1,'human')", [
      ids.org1,
      ids.conversation,
    ]),
  );
  ok("transferência entre empresas negada", () => {});
  await a.query(
    "insert into storage.objects(bucket_id,name) values('documents',$1)",
    [ids.org1 + "/documento.pdf"],
  );
  const file = await b.query("select * from storage.objects");
  ok("storage privado: outra empresa não lê documento", () =>
    assert.equal(file.rowCount, 0),
  );
  await assert.rejects(
    b.query(
      "insert into storage.objects(bucket_id,name) values('documents',$1)",
      [ids.org1 + "/intruso.pdf"],
    ),
  );
  ok("storage privado: upload cruzado negado", () => {});
  const tag = randomUUID();
  await a.query(
    "insert into tags(id,organization_id,name) values($1,$2,'VIP')",
    [tag, ids.org1],
  );
  await a.query("select set_contact_collection($1,$2,'tag',$3::uuid[])", [
    ids.org1,
    tag,
    [ids.c1, ids.c1],
  ]);
  const ct = await a.query("select * from contact_tags where tag_id=$1", [tag]);
  ok("etiquetas são transacionais e deduplicadas", () =>
    assert.equal(ct.rowCount, 1),
  );
  await assert.rejects(
    a.query("select set_contact_collection($1,$2,'tag',$3::uuid[])", [
      ids.org1,
      tag,
      [ids.c2],
    ]),
  );
  ok("agrupamento rejeita contato de outra empresa", () => {});
  await admin.query("select sync_template_snapshot($1,$2,'[]'::jsonb)", [
    ids.org1,
    ids.conn1,
  ]);
  const stale = await a.query("select status from templates where id=$1", [
    ids.t1,
  ]);
  ok("snapshot remove aprovação de template ausente na Meta", () =>
    assert.equal(stale.rows[0].status, "UNAVAILABLE"),
  );
  await assert.rejects(
    a.query("select sync_template_snapshot($1,$2,'[]'::jsonb)", [
      ids.org1,
      ids.conn1,
    ]),
  );
  ok("cliente não invoca sincronização privilegiada", () => {});
  await admin.query(
    "update message_queue set status='uncertain' where campaign_id=$1",
    [campaign],
  );
  await assert.rejects(
    a.query("select erase_contact($1,$2)", [ids.org1, ids.c1]),
  );
  ok("exclusão bloqueada quando há envio incerto", () => {});
  await admin.query(
    "update message_queue set status='cancelled' where campaign_id=$1",
    [campaign],
  );
  await a.query("select erase_contact($1,$2)", [ids.org1, ids.c1]);
  const erased = await admin.query("select * from contacts where id=$1", [
    ids.c1,
  ]);
  const history = await admin.query("select * from conversations where id=$1", [
    ids.conversation,
  ]);
  ok("exclusão apaga contato e históricos relacionados", () => {
    assert.equal(erased.rowCount, 0);
    assert.equal(history.rowCount, 0);
  });
  const other = await b.query("select * from contacts where id=$1", [ids.c2]);
  ok("exclusão preserva dados da outra empresa", () =>
    assert.equal(other.rowCount, 1),
  );
  const receiptConversationInsert = await admin.query(
    "insert into conversations(organization_id,contact_id,connection_id) values($1,$2,$3) on conflict(organization_id,contact_id,connection_id) do nothing returning id",
    [ids.org2, ids.c2, ids.conn2],
  );
  const receiptConversation =
    receiptConversationInsert.rows[0]?.id ??
    (
      await admin.query(
        "select id from conversations where organization_id=$1 and contact_id=$2 and connection_id=$3",
        [ids.org2, ids.c2, ids.conn2],
      )
    ).rows[0].id;
  const receiptMessage = randomUUID(),
    foreignReceiptMessage = randomUUID(),
    receiptExternal = "wamid.test." + randomUUID(),
    foreignExternal = "wamid.scope." + randomUUID();
  const receiptEvent = randomUUID(),
    foreignEvent = randomUUID();
  await admin.query(
    "insert into messages(id,organization_id,conversation_id,direction,sender_type,status) values($1,$3,$4,'outbound','human','pending'),($2,$3,$4,'outbound','human','pending')",
    [receiptMessage, foreignReceiptMessage, ids.org2, receiptConversation],
  );
  await admin.query(
    "insert into webhook_events(id,organization_id,provider,external_id,payload) values($1::uuid,$2::uuid,'meta',$1::uuid::text,$3::jsonb),($4::uuid,$5::uuid,'meta',$4::uuid::text,$6::jsonb)",
    [
      receiptEvent,
      ids.org2,
      JSON.stringify({
        statuses: [{ id: receiptExternal, status: "delivered" }],
      }),
      foreignEvent,
      ids.org1,
      JSON.stringify({ statuses: [{ id: foreignExternal, status: "read" }] }),
    ],
  );
  const delivered = await admin.query(
    "update messages set external_id=$1,status='sent' where id=$2 returning status",
    [receiptExternal, receiptMessage],
  );
  ok("retorno Meta antecipado prevalece sobre confirmação de envio", () =>
    assert.equal(delivered.rows[0].status, "delivered"),
  );
  await admin.query("update messages set status='read' where id=$1", [
    receiptMessage,
  ]);
  const monotonic = await admin.query(
    "update messages set status='sent' where id=$1 returning status",
    [receiptMessage],
  );
  ok("confirmação tardia não regride mensagem já lida", () =>
    assert.equal(monotonic.rows[0].status, "read"),
  );
  const scoped = await admin.query(
    "update messages set external_id=$1,status='sent' where id=$2 returning status",
    [foreignExternal, foreignReceiptMessage],
  );
  ok("retorno de outra empresa não altera status da mensagem", () =>
    assert.equal(scoped.rows[0].status, "sent"),
  );
  const receiptCampaign = randomUUID(),
    receiptRecipient = randomUUID();
  await admin.query(
    "insert into campaigns(id,organization_id,name,connection_id,template_id)values($1,$2,'Receipt test',$3,$4)",
    [receiptCampaign, ids.org2, ids.conn2, ids.t2],
  );
  const campaignReceipt = await admin.query(
    "insert into campaign_recipients(id,organization_id,campaign_id,contact_id,external_message_id,status)values($1,$2,$3,$4,$5,'sent') returning status",
    [receiptRecipient, ids.org2, receiptCampaign, ids.c2, receiptExternal],
  );
  ok("campanha reconcilia entrega que chegou antes da confirmação", () =>
    assert.equal(campaignReceipt.rows[0].status, "delivered"),
  );
  await admin.query(
    "update campaign_recipients set status='responded' where id=$1",
    [receiptRecipient],
  );
  const responded = await admin.query(
    "update campaign_recipients set status='read' where id=$1 returning status",
    [receiptRecipient],
  );
  ok("retorno tardio preserva resposta do destinatário na campanha", () =>
    assert.equal(responded.rows[0].status, "responded"),
  );
  const failedExternal = "wamid.payment." + randomUUID();
  await admin.query(
    "insert into webhook_events(organization_id,provider,external_id,payload) values($1,'meta',$2,$3)",
    [
      ids.org2,
      "payment." + randomUUID(),
      JSON.stringify({
        statuses: [
          {
            id: failedExternal,
            status: "failed",
            errors: [
              { code: 131042, title: "Business eligibility payment issue" },
            ],
          },
        ],
      }),
    ],
  );
  const failedRecipient = await admin.query(
    "insert into campaign_recipients(organization_id,campaign_id,contact_id,status,external_message_id) values($1,$2,$3,'sent',$4) on conflict(organization_id,campaign_id,contact_id) do update set status='sent',external_message_id=excluded.external_message_id returning status,delivery_error_code",
    [ids.org2, receiptCampaign, ids.c2, failedExternal],
  );
  // A prior responded recipient must keep its state; use a fresh campaign to test the failure code.
  const failedCampaign = randomUUID();
  await admin.query(
    "insert into campaigns(id,organization_id,name,connection_id,template_id) values($1,$2,'Failed image receipt',$3,$4)",
    [failedCampaign, ids.org2, ids.conn2, ids.t2],
  );
  const paymentResult = await admin.query(
    "insert into campaign_recipients(organization_id,campaign_id,contact_id,status,external_message_id) values($1,$2,$3,'sent',$4) returning status,delivery_error_code",
    [ids.org2, failedCampaign, ids.c2, failedExternal],
  );
  ok("erro Meta de pagamento antecipado persiste no destinatário", () =>
    assert.deepEqual(paymentResult.rows[0], {
      status: "failed",
      delivery_error_code: 131042,
    }),
  );
  assert.equal(failedRecipient.rows[0].status, "responded");
  await admin.query("delete from campaigns where id=$1", [failedCampaign]);
  await admin.query(
    "delete from webhook_events where organization_id=$1 and external_id like 'payment.%'",
    [ids.org2],
  );
  await admin.query("delete from campaigns where id=$1", [receiptCampaign]);
  await admin.query("delete from messages where id=any($1::uuid[])", [
    [receiptMessage, foreignReceiptMessage],
  ]);
  await admin.query("delete from webhook_events where id=any($1::uuid[])", [
    [receiptEvent, foreignEvent],
  ]);
  if (receiptConversationInsert.rowCount)
    await admin.query("delete from conversations where id=$1", [
      receiptConversation,
    ]);
  const mediaAsset = randomUUID();
  await admin.query(
    "insert into campaign_media(id,organization_id,connection_id,storage_path,provider_media_id,mime_type,file_size,sha256,expires_at)values($1,$2,$3,$4,'123456','image/jpeg',100,$5,now()+interval '1 day')",
    [
      mediaAsset,
      ids.org1,
      ids.conn1,
      ids.org1 + "/campaigns/" + mediaAsset + ".jpg",
      "a".repeat(64),
    ],
  );
  ok("mídia privada pode ser consultada pela própria empresa", () => {});
  assert.equal(
    (await a.query("select id from campaign_media where id=$1", [mediaAsset]))
      .rowCount,
    1,
  );
  const foreignMedia = await b.query(
    "select id from campaign_media where id=$1",
    [mediaAsset],
  );
  ok("RLS impede consultar mídia de outra empresa", () =>
    assert.equal(foreignMedia.rowCount, 0),
  );
  await assert.rejects(
    a.query(
      "insert into campaign_media(organization_id,connection_id,storage_path,provider_media_id,mime_type,file_size,sha256,expires_at)values($1,$2,$3,'999999','image/jpeg',100,$4,now()+interval '1 day')",
      [
        ids.org1,
        ids.conn1,
        ids.org1 + "/campaigns/" + randomUUID() + ".jpg",
        "b".repeat(64),
      ],
    ),
    (error) => error.code === "42501",
  );
  ok("cliente não forja autorização de mídia na Meta", () => {});
  await admin.query("delete from campaign_media where id=$1", [mediaAsset]);
  const pendingId = randomUUID(),
    verifiedId = randomUUID();
  await admin.query(
    "insert into connections(id,organization_id,provider,instance_name,name,pending_phone_number_id,waba_id,status) values($1,$2,'meta','pending-test','Pending number','99999999999999999999','88888','unverified')",
    [pendingId, ids.org1],
  );
  await admin.query(
    "insert into connections(id,organization_id,provider,instance_name,name,phone_number_id,waba_id,status) values($1,$2,'meta','verified-test','Verified number','99999999999999999999','88888','open')",
    [verifiedId, ids.org2],
  );
  ok(
    "cadastro pendente não reserva identidade global de outra empresa",
    () => {},
  );
  await assert.rejects(
    admin.query("update connections set status='open' where id=$1", [
      pendingId,
    ]),
  );
  ok(
    "cadastro pendente não pode ser ativado sem validar a identidade",
    () => {},
  );
  await assert.rejects(
    admin.query(
      "update connections set pending_phone_number_id=null,phone_number_id='99999999999999999999',status='open' where id=$1",
      [pendingId],
    ),
  );
  ok("identidade validada continua única entre empresas", () => {});
  await admin.query("delete from connections where id=any($1::uuid[])", [
    [pendingId, verifiedId],
  ]);
  await admin.query(
    readFileSync(
      new URL("../supabase/tests/audiences.sql", import.meta.url),
      "utf8",
    ),
  );
  ok(
    "bases de campanha: importação atômica, deduplicação, idempotência, isolamento, pesquisa e vínculo persistente",
    () => {},
  );
  await admin.query(
    readFileSync(
      new URL("../supabase/tests/operations.sql", import.meta.url),
      "utf8",
    ),
  );
  ok(
    "operações: fila, agendamento, idempotência, IA pausada, conhecimento e relatórios",
    () => {},
  );
  await admin.query(
    readFileSync(
      new URL("../supabase/tests/campaign_submission.sql", import.meta.url),
      "utf8",
    ),
  );
  ok(
    "ativação de campanha: confirmação, idempotência, exclusão sem consentimento e execução somente no horário",
    () => {},
  );
  await admin.query(
    readFileSync(
      new URL("../supabase/tests/list_consent.sql", import.meta.url),
      "utf8",
    ),
  );
  ok(
    "autorizações em lote: confirmação, lista completa, descadastros, atomicidade, repetição e isolamento",
    () => {},
  );
  await admin.query(
    readFileSync(
      new URL("../supabase/tests/campaign_contacts.sql", import.meta.url),
      "utf8",
    ),
  );
  ok(
    "número em rascunho: telefone sem nome, repetição, autorização explícita, descadastro e bloqueio após ativação",
    () => {},
  );
  await admin.query(
    readFileSync(
      new URL("../supabase/tests/campaign_consent.sql", import.meta.url),
      "utf8",
    ),
  );
  ok(
    "autorização da campanha: 1.005 destinatários, seleção parcial, declaração explícita, revogação, repetição e isolamento",
    () => {},
  );
  await admin.query(
    readFileSync(
      new URL("../supabase/tests/chat_experience.sql", import.meta.url),
      "utf8",
    ),
  );
  ok(
    "chat: mídia privada, resposta nativa, reação, idempotência, janela de atendimento e isolamento",
    () => {},
  );
  const mergeOrg = randomUUID(),
    mergeList = randomUUID(),
    mergeRequest = randomUUID();
  await admin.query(
    "insert into organizations(id,name) values($1,'Concorrência de atualização')",
    [mergeOrg],
  );
  await admin.query(
    "insert into organization_members(organization_id,user_id,role) values($1,$2,'admin')",
    [mergeOrg, ids.u1],
  );
  await admin.query(
    "insert into contact_lists(id,organization_id,name) values($1,$2,'Base concorrente')",
    [mergeList, mergeOrg],
  );
  await Promise.all([login(a, ids.u1), login(b, ids.u1)]);
  const mergeArgs = [
    mergeOrg,
    mergeList,
    JSON.stringify([{ name: "Lead concorrente", phone: "+999123456789" }]),
    mergeRequest,
  ];
  const merged = await Promise.all([
    a.query(
      "select merge_contact_list($1,$2,$3::jsonb,$4,true) result",
      mergeArgs,
    ),
    b.query(
      "select merge_contact_list($1,$2,$3::jsonb,$4,true) result",
      mergeArgs,
    ),
  ]);
  const mergeCount = await admin.query(
    "select (select count(*) from contacts where organization_id=$1) contacts,(select count(*) from contact_list_members where organization_id=$1) members,(select count(*) from private.list_merge_requests where organization_id=$1) requests",
    [mergeOrg],
  );
  ok(
    "atualizações concorrentes da mesma solicitação não duplicam contato, membro ou histórico",
    () => {
      assert.equal(
        merged.filter((r) => r.rows[0].result.repeated === true).length,
        1,
      );
      assert.deepEqual(mergeCount.rows[0], {
        contacts: "1",
        members: "1",
        requests: "1",
      });
    },
  );
  await admin.query(
    readFileSync(
      new URL("../supabase/tests/immediate_reply.sql", import.meta.url),
      "utf8",
    ),
  );
  ok(
    "resposta imediata: alvo exato, reserva exclusiva, isolamento, janela e ausência de repetição",
    () => {},
  );
  const fastContact = randomUUID(),
    fastConversation = randomUUID(),
    fastMessage = randomUUID();
  await admin.query(
    "insert into contacts(id,organization_id,name,phone) values($1,$2,'Fast concurrent','+99965656565')",
    [fastContact, ids.org1],
  );
  await admin.query(
    "update connections set phone_number_id='123456' where id=$1",
    [ids.conn1],
  );
  await admin.query(
    "insert into conversations(id,organization_id,contact_id,connection_id,control,last_customer_message_at) values($1,$2,$3,$4,'human',now())",
    [fastConversation, ids.org1, fastContact, ids.conn1],
  );
  await admin.query(
    "insert into messages(id,organization_id,conversation_id,direction,sender_type,content) values($1,$2,$3,'outbound','human','{\"text\":\"Concurrency fixture\"}')",
    [fastMessage, ids.org1, fastConversation],
  );
  await admin.query(
    "insert into outbound_jobs(organization_id,conversation_id,message_id,control_version,sender_type) values($1,$2,$3,0,'human')",
    [ids.org1, fastConversation, fastMessage],
  );
  await a.query("set role service_role");
  await b.query("set role service_role");
  const fastClaims = await Promise.all([
    a.query("select claim_human_reply($1,$2,$3) result", [
      ids.org1,
      fastMessage,
      ids.u1,
    ]),
    b.query("select claim_human_reply($1,$2,$3) result", [
      ids.org1,
      fastMessage,
      ids.u1,
    ]),
  ]);
  ok(
    "concorrência real: duas solicitações imediatas reservam a resposta uma única vez",
    () => {
      assert.equal(
        fastClaims.filter((r) => r.rows[0].result.claimed === true).length,
        1,
      );
    },
  );
  // The disposable database and all concurrency fixtures are removed in finally.
  console.log(
    `\n${count} verificações de PostgreSQL passaram; duas sessões independentes usadas nos testes de concorrência.`,
  );
} finally {
  await Promise.allSettled([admin?.end(), a?.end(), b?.end()]);
  try {
    docker("rm", "-f", name);
  } catch {
    /* Container may already be stopped. */
  }
}
