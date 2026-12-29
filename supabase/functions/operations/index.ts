import { dispatchManualReply } from "../_shared/reply-dispatch.ts";
import { prepareChatMedia, readChatMedia } from "../_shared/chat-media.ts";
import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { z } from "npm:zod@4.6.7";
import {
  authenticated,
  credentials,
  graphVersion,
  cors,
  database,
  env,
  rpc,
  saveCredentials,
  SafeError,
} from "../_shared/runtime.ts";
import { generate } from "../_shared/ai.ts";
import { extractDocx } from "../_shared/documents.ts";
import { prepareImage, campaignVariables } from "../_shared/media.ts";
import { templatePayload } from "../_shared/messaging.ts";
const uuid = z.uuid();
export async function handler(request: Request) {
  const c = cors(request);
  const respond = (data: unknown, status = 200) =>
    Response.json(data, { status, headers: c.headers });
  if (!c.allowed) return respond({ error: "Origem não autorizada." }, 403);
  if (request.method === "OPTIONS")
    return new Response(null, { status: 204, headers: c.headers });
  if (request.method !== "POST")
    return respond({ error: "Método inválido." }, 405);
  try {
    const raw = await request.text();
    if (raw.length > 1048576)
      throw new SafeError("Requisição muito grande.", 413);
    const input = JSON.parse(raw);
    if (
      raw.length > 40000 &&
      !["campaign.preview", "campaign.submit"].includes(input?.action)
    )
      throw new SafeError("Requisição muito grande.", 413);
    const org = uuid.parse(input.organization_id);
    const db = database();
    const member = await authenticated(request, db, org);
    const action = input.action;
    if (["openai.configure", "meta.app.configure"].includes(action))
      throw new SafeError(
        "Credenciais são administradas exclusivamente no backend.",
        403,
      );
    if (
      ["api_key", "access_token", "app_secret", "verify_token"].some((field) =>
        Object.hasOwn(input, field),
      )
    )
      throw new SafeError(
        "Este endpoint aceita somente identificadores. Configure credenciais pelo backend.",
      );
    if (action === "readiness") {
      const { data } = await db
        .from("connections")
        .select("id,status,phone_number_id")
        .eq("organization_id", org);
      const metaApp = await rpc(db, "load_integration_secret", {
        org,
        secret_kind: "meta_app",
      });
      return respond({
        evolution: {
          configured: !!(await rpc(db, "load_integration_secret", {
            org,
            secret_kind: "evolution",
          })),
          expected_version: env("EVOLUTION_EXPECTED_VERSION") ?? null,
          read_only: env("EVOLUTION_READ_ONLY") !== "false",
        },
        credential_management: "backend_only",
        chat_media_version: 1,
        chat_dispatch_version: 1,
        outbound_enabled: env("OUTBOUND_ENABLED") === "true",
        campaigns_enabled:
          env("OUTBOUND_ENABLED") === "true" ||
          env("CAMPAIGNS_ENABLED") === "true",
        can_manage_campaigns: ["admin", "supervisor"].includes(member.role),
        human_replies_enabled:
          env("OUTBOUND_ENABLED") === "true" ||
          env("HUMAN_REPLIES_ENABLED") === "true",
        graph_version_configured: !!env("META_GRAPH_VERSION") || !!metaApp,
        webhook_configured:
          !!metaApp || (!!env("META_APP_SECRET") && !!env("META_VERIFY_TOKEN")),
        openai_configured: !!(await rpc(db, "load_integration_secret", {
          org,
          secret_kind: "openai",
        })),
        connections: data ?? [],
        webhook_url: `${env("SUPABASE_URL")}/functions/v1/whatsapp-webhook?organization_id=${org}`,
      });
    }
    if (action === "chat.dispatch") {
      return respond(
        await dispatchManualReply(
          db,
          org,
          uuid.parse(input.message_id),
          member.user.id,
        ),
      );
    }
    if (action === "chat.media.prepare") {
      const data = z
        .object({
          conversation_id: uuid,
          storage_path: z.string().max(240),
          filename: z.string().min(1).max(180),
        })
        .parse(input);
      return respond(
        await prepareChatMedia(
          db,
          org,
          data.conversation_id,
          data.storage_path,
          data.filename,
          member.user.id,
        ),
      );
    }
    if (action === "chat.media.read") {
      const data = await readChatMedia(db, org, uuid.parse(input.message_id));
      return new Response(data.bytes, {
        headers: {
          ...c.headers,
          "Content-Type": "application/octet-stream",
          "X-Media-Type": data.mime,
          "Access-Control-Expose-Headers": "X-Media-Type",
          "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(data.filename)}`,
          "X-Content-Type-Options": "nosniff",
          "Cache-Control": "private, no-store",
        },
      });
    }
    if (!["admin", "supervisor"].includes(member.role))
      throw new SafeError(
        "Apenas administradores e supervisores podem executar esta operação.",
        403,
      );
    if (action === "meta.draft") {
      if (member.role !== "admin")
        throw new SafeError(
          "Apenas administradores podem cadastrar números.",
          403,
        );
      const identifiers = z
        .object({
          name: z.string().trim().min(2).max(120),
          phone_number_id: z.string().regex(/^\d{1,30}$/),
          waba_id: z.string().regex(/^\d{1,30}$/),
        })
        .parse(input);
      const { data: existing, error: lookupError } = await db
        .from("connections")
        .select("id,provider,status,waba_id")
        .eq("organization_id", org)
        .or(
          `phone_number_id.eq.${identifiers.phone_number_id},pending_phone_number_id.eq.${identifiers.phone_number_id}`,
        )
        .maybeSingle();
      if (lookupError)
        throw new SafeError(
          "Não foi possível verificar o cadastro existente.",
          503,
        );
      if (existing?.provider === "evolution")
        throw new SafeError(
          "Este número pertence a uma conexão Evolution. Use a configuração dessa conexão.",
          409,
        );
      if (existing && existing.waba_id !== identifiers.waba_id)
        throw new SafeError(
          "A WABA informada difere do cadastro existente. Confira os identificadores antes de alterar a conexão.",
          409,
        );
      const write = existing
        ? await db
            .from("connections")
            .update({ name: identifiers.name })
            .eq("organization_id", org)
            .eq("id", existing.id)
        : await db.from("connections").upsert(
            {
              id: crypto.randomUUID(),
              organization_id: org,
              provider: "meta",
              instance_name: "meta_" + identifiers.phone_number_id,
              name: identifiers.name,
              phone_number_id: null,
              pending_phone_number_id: identifiers.phone_number_id,
              waba_id: identifiers.waba_id,
              status: "unverified",
            },
            {
              onConflict: "organization_id,instance_name",
              ignoreDuplicates: true,
            },
          );
      if (write.error)
        throw new SafeError(
          "Cadastro não confirmado. Confira os identificadores e atualize a lista antes de tentar novamente.",
          409,
        );
      // A concurrent validation must never be overwritten by a draft save.
      const { data: record, error: readError } = await db
        .from("connections")
        .select("id,status,waba_id,provider")
        .eq("organization_id", org)
        .or(
          `phone_number_id.eq.${identifiers.phone_number_id},pending_phone_number_id.eq.${identifiers.phone_number_id}`,
        )
        .single();
      if (
        readError ||
        !record ||
        record.provider !== "meta" ||
        record.waba_id !== identifiers.waba_id
      )
        throw new SafeError(
          "Cadastro não confirmado. Atualize a lista antes de tentar novamente.",
          409,
        );
      const { error: auditError } = await db.from("audit_logs").insert({
        organization_id: org,
        actor_id: member.user.id,
        action: "connection.draft",
        entity_type: "connection",
        entity_id: record.id,
      });
      if (auditError)
        throw new SafeError(
          "Número cadastrado; auditoria não confirmada. Atualize a lista antes de repetir.",
          409,
        );
      return respond({
        saved: true,
        connection_id: record.id,
        status: record.status,
      });
    }
    if (action === "meta.connect") {
      if (member.role !== "admin")
        throw new SafeError(
          "Apenas administradores podem configurar números.",
          403,
        );
      const identifiers = z
        .object({
          name: z.string().min(2).max(120),
          phone_number_id: z.string().regex(/^\d{1,30}$/),
          waba_id: z.string().regex(/^\d{1,30}$/),
        })
        .parse(input);
      const { data: existing, error: existingError } = await db
        .from("connections")
        .select("id,provider")
        .eq("organization_id", org)
        .or(
          `phone_number_id.eq.${identifiers.phone_number_id},pending_phone_number_id.eq.${identifiers.phone_number_id}`,
        )
        .maybeSingle();
      if (existingError)
        throw new SafeError("Não foi possível verificar o número.", 503);
      if (existing?.provider === "evolution")
        throw new SafeError(
          "Este número pertence a uma conexão Evolution existente. Configure a Meta pelo fluxo dessa conexão.",
        );
      const provisioned = await rpc(db, "load_integration_secret", {
        org,
        secret_kind: "meta_phone:" + identifiers.phone_number_id,
      });
      const config = await credentials<{
        access_token: string;
        phone_number_id: string;
        waba_id: string;
      }>(
        db,
        org,
        provisioned
          ? "meta_phone:" + identifiers.phone_number_id
          : existing
            ? "meta:" + existing.id
            : "meta_phone:" + identifiers.phone_number_id,
      );
      if (
        config.phone_number_id !== identifiers.phone_number_id ||
        config.waba_id !== identifiers.waba_id
      )
        throw new SafeError(
          "Os identificadores não correspondem às credenciais autorizadas no backend.",
          403,
        );
      const version = await graphVersion(db, org);
      const response = await fetch(
        `https://graph.facebook.com/${version}/${config.waba_id}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating&limit=100`,
        {
          headers: { Authorization: `Bearer ${config.access_token}` },
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!response.ok)
        throw new SafeError(
          `Meta recusou a verificação (HTTP ${response.status}). Confira token e permissões.`,
        );
      const phones = await response.json();
      const phone = phones.data?.find(
        (p: { id: string }) => p.id === config.phone_number_id,
      );
      if (!phone)
        throw new SafeError(
          "Número não encontrado nesta WABA. Nenhum registro foi criado.",
        );
      const { data: connection, error } = await db
        .from("connections")
        .upsert(
          {
            id: existing?.id ?? crypto.randomUUID(),
            organization_id: org,
            provider: "meta",
            instance_name: "meta_" + config.phone_number_id,
            name: identifiers.name,
            phone_number_id: config.phone_number_id,
            pending_phone_number_id: null,
            waba_id: config.waba_id,
            phone: phone.display_phone_number,
            business_name: phone.verified_name,
            quality: phone.quality_rating,
            status: "open",
          },
          { onConflict: "organization_id,instance_name" },
        )
        .select("id")
        .single();
      if (error || !connection)
        throw new SafeError(
          "Não foi possível salvar o número; ele pode estar vinculado a outra empresa.",
        );
      await saveCredentials(db, org, "meta:" + connection.id, config);
      return respond({ saved: true });
    }
    if (action === "campaign.preview" || action === "campaign.submit") {
      const userDb = createClient(
        env("SUPABASE_URL")!,
        env("SUPABASE_ANON_KEY")!,
        {
          global: {
            headers: { Authorization: request.headers.get("authorization")! },
          },
          auth: { persistSession: false, autoRefreshToken: false },
        },
      );
      if (action === "campaign.preview") {
        const contacts = z.array(uuid).min(1).max(5000).parse(input.contacts);
        const { data, error } = await userDb.rpc("campaign_audience_summary", {
          org,
          contacts,
        });
        if (error) throw new SafeError(error.message, 409);
        return respond(data);
      }
      if (
        env("OUTBOUND_ENABLED") !== "true" &&
        env("CAMPAIGNS_ENABLED") !== "true"
      )
        throw new SafeError(
          "O envio de campanhas ainda não foi liberado no backend.",
          503,
        );
      const data = z
        .object({
          request_id: uuid,
          delivery_mode: z.enum(["now", "schedule"]),
          confirmed: z.literal(true),
          confirmed_count: z.number().int().min(1).max(5000),
          configuration: z
            .object({
              campaign_name: z.string().trim().min(3).max(120),
              connection: uuid,
              template: uuid,
              contacts: z.array(uuid).min(1).max(5000),
              variables_data: z.record(z.string(), z.string().max(2048)),
              scheduled: z.string().nullable(),
              agent: uuid.nullable(),
              audience_list: uuid.nullable(),
            })
            .strict(),
        })
        .parse(input);
      const config = data.configuration;
      if (
        data.delivery_mode === "schedule" &&
        (!config.scheduled ||
          !Number.isFinite(Date.parse(config.scheduled)) ||
          Date.parse(config.scheduled) <= Date.now())
      )
        throw new SafeError(
          "Informe uma data e um horário futuros para agendar.",
        );
      if (data.delivery_mode === "now") config.scheduled = null;
      const { data: template, error: templateError } = await db
        .from("templates")
        .select("*")
        .eq("organization_id", org)
        .eq("connection_id", config.connection)
        .eq("id", config.template)
        .single();
      if (templateError || template?.status !== "APPROVED")
        throw new SafeError(
          "Selecione um template aprovado para o número da campanha.",
        );
      templatePayload(
        template,
        await campaignVariables(
          db,
          org,
          config.connection,
          template,
          config.variables_data,
        ),
        "5511999999999",
      );
      const meta = await credentials<{ phone_number_id: string }>(
        db,
        org,
        "meta:" + config.connection,
      );
      const { data: connection } = await db
        .from("connections")
        .select("status,phone_number_id")
        .eq("organization_id", org)
        .eq("id", config.connection)
        .single();
      if (
        connection?.status !== "open" ||
        !connection.phone_number_id ||
        connection.phone_number_id !== meta.phone_number_id
      )
        throw new SafeError(
          "O número oficial precisa ter uma conexão Meta verificada.",
        );
      await graphVersion(db, org);
      if (
        !(await rpc(db, "load_integration_secret", {
          org,
          secret_kind: "meta_app",
        })) &&
        !env("META_APP_SECRET")
      )
        throw new SafeError(
          "Configure o webhook Meta antes de ativar a campanha.",
          503,
        );
      const { data: result, error } = await userDb.rpc("submit_campaign", {
        org,
        request_id: data.request_id,
        configuration: config,
        delivery_mode: data.delivery_mode,
        confirmed_count: data.confirmed_count,
      });
      if (error) throw new SafeError(error.message, 409);
      return respond(result);
    }
    if (action === "media.prepare") {
      const data = z
        .object({ connection_id: uuid, storage_path: z.string().max(240) })
        .parse(input);
      const image = await prepareImage(
        db,
        org,
        data.connection_id,
        data.storage_path,
        member.user.id,
      );
      const { data: preview, error } = await db.storage
        .from("media")
        .createSignedUrl(image.storage_path, 3600);
      if (error)
        throw new SafeError(
          "Imagem preparada, mas a prévia não pôde ser gerada. Tente novamente.",
          503,
        );
      return respond({
        asset_id: image.id,
        storage_path: image.storage_path,
        mime_type: image.mime_type,
        file_size: image.file_size,
        preview_url: preview.signedUrl,
      });
    }
    if (action === "campaign.preview_existing") {
      const id = uuid.parse(input.campaign_id);
      const userDb = createClient(
        env("SUPABASE_URL")!,
        env("SUPABASE_ANON_KEY")!,
        {
          global: {
            headers: { Authorization: request.headers.get("authorization")! },
          },
          auth: { persistSession: false, autoRefreshToken: false },
        },
      );
      const { data, error } = await userDb.rpc("campaign_activation_preview", {
        org,
        campaign: id,
      });
      if (error) throw new SafeError(error.message, 409);
      return respond(data);
    }
    if (action === "campaign.prepare") {
      if (
        env("OUTBOUND_ENABLED") !== "true" &&
        env("CAMPAIGNS_ENABLED") !== "true"
      )
        throw new SafeError(
          "Envios estão bloqueados no backend. Configure Meta, webhook e agendador e autorize OUTBOUND_ENABLED antes de ativar campanhas.",
          503,
        );
      if (input.confirmed !== true)
        throw new SafeError("Confirme explicitamente o início dos envios.");
      const id = uuid.parse(input.campaign_id);
      const confirmedCount = z
        .number()
        .int()
        .min(1)
        .max(5000)
        .parse(input.confirmed_count);
      const { data: campaign } = await db
        .from("campaigns")
        .select("*,templates(*)")
        .eq("organization_id", org)
        .eq("id", id)
        .single();
      if (!campaign?.templates)
        throw new SafeError("Campanha ou template indisponível.");
      templatePayload(
        campaign.templates,
        await campaignVariables(
          db,
          org,
          campaign.connection_id,
          campaign.templates,
          campaign.variables,
        ),
        "5511999999999",
      ); // Validate components without any provider call.
      const meta = await rpc(db, "load_integration_secret", {
        org,
        secret_kind: "meta:" + campaign.connection_id,
      });
      if (
        !meta ||
        !(await graphVersion(db, org)) ||
        (!(await rpc(db, "load_integration_secret", {
          org,
          secret_kind: "meta_app",
        })) &&
          !env("META_APP_SECRET"))
      )
        throw new SafeError(
          "Configure credenciais Meta, versão Graph e webhook antes de enviar.",
          503,
        );
      const userDb = createClient(
        env("SUPABASE_URL")!,
        env("SUPABASE_ANON_KEY")!,
        {
          global: {
            headers: { Authorization: request.headers.get("authorization")! },
          },
          auth: { persistSession: false, autoRefreshToken: false },
        },
      );
      const { data, error } = await userDb.rpc("activate_saved_campaign", {
        org,
        campaign: id,
        confirmed_count: confirmedCount,
      });
      if (error) throw new SafeError(error.message, 409);
      return respond(data);
    }
    if (action === "agent.test") {
      const id = uuid.parse(input.agent_id);
      const history = z
        .array(
          z.object({
            role: z.enum(["user", "assistant"]),
            content: z.string().min(1).max(6000),
          }),
        )
        .min(1)
        .max(20)
        .parse(input.history);
      const { data: agent } = await db
        .from("ai_agents")
        .select("*")
        .eq("organization_id", org)
        .eq("id", id)
        .single();
      if (!agent) throw new SafeError("Agente não encontrado.");
      return respond(await generate(db, agent, history));
    }
    if (action === "document.process") {
      const id = uuid.parse(input.document_id);
      const { data: doc } = await db
        .from("knowledge_documents")
        .select("*")
        .eq("organization_id", org)
        .eq("id", id)
        .single();
      if (!doc?.storage_path?.startsWith(org + "/"))
        throw new SafeError("Documento privado não encontrado.");
      const { data: file, error } = await db.storage
        .from("documents")
        .download(doc.storage_path);
      if (error || !file)
        throw new SafeError("Não foi possível ler o documento.");
      if (file.size > 5 * 1024 * 1024)
        throw new SafeError("O processamento aceita arquivos de até 5 MB.");
      await db
        .from("knowledge_documents")
        .update({ status: "processing" })
        .eq("id", id)
        .eq("organization_id", org);
      try {
        let text = "";
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (doc.storage_path.toLowerCase().endsWith(".txt"))
          text = new TextDecoder().decode(bytes);
        else if (doc.storage_path.toLowerCase().endsWith(".pdf")) {
          const { extractText } = await import("npm:unpdf@3.1.0");
          text = (await extractText(bytes, { mergePages: true })).text;
        } else if (doc.storage_path.toLowerCase().endsWith(".docx")) {
          text = extractDocx(bytes);
        } else
          throw new SafeError(
            "Formato não suportado. Utilize PDF, TXT ou DOCX.",
          );
        if (!text.trim() || text.length > 200000)
          throw new SafeError(
            "Documento sem texto extraível ou maior que 200.000 caracteres. PDFs digitalizados exigem OCR externo.",
          );
        const { error: saveError } = await db
          .from("knowledge_documents")
          .update({ content: text, status: "ready" })
          .eq("organization_id", org)
          .eq("id", id);
        if (saveError) throw saveError;
        return respond({ processed: true, characters: text.length });
      } catch (error) {
        await db
          .from("knowledge_documents")
          .update({ status: "failed" })
          .eq("id", id)
          .eq("organization_id", org);
        throw error instanceof SafeError
          ? error
          : new SafeError(
              "Falha ao extrair o arquivo. Verifique se está íntegro e contém texto.",
            );
      }
    }
    throw new SafeError("Operação não suportada.");
  } catch (error) {
    return respond(
      {
        error:
          error instanceof SafeError
            ? error.message
            : error instanceof z.ZodError
              ? "Confira os campos informados."
              : "Operação não confirmada. Atualize e consulte a configuração.",
      },
      error instanceof SafeError ? error.status : 400,
    );
  }
}
if (import.meta.main) Deno.serve(handler);
