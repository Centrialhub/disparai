import { chatOutgoingPayload } from "../_shared/chat-media.ts";
import {
  database,
  env,
  graphSend,
  rpc,
  SafeError,
} from "../_shared/runtime.ts";
import { campaignVariables } from "../_shared/media.ts";
import { templatePayload } from "../_shared/messaging.ts";
import { generate } from "../_shared/ai.ts";
export async function handler(request: Request) {
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const secret = env("WORKER_SECRET");
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return Response.json({ error: "Não autorizado" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const outboundEnabled = env("OUTBOUND_ENABLED") === "true";
  const campaignsEnabled =
    outboundEnabled || env("CAMPAIGNS_ENABLED") === "true";
  const humanRepliesEnabled =
    outboundEnabled || env("HUMAN_REPLIES_ENABLED") === "true";
  if (body?.mode === "health")
    return Response.json({
      healthy: true,
      chat_media_version: 1,
      outbound_enabled: outboundEnabled,
      human_replies_enabled: humanRepliesEnabled,
      campaigns_enabled: campaignsEnabled,
    });
  // Fail closed during installation/audit. Never sends just because a function was deployed.
  if (!outboundEnabled && !humanRepliesEnabled && !campaignsEnabled)
    return Response.json({
      blocked: true,
      reason: "OUTBOUND_ENABLED não autorizado",
    });
  const db = database();
  const leaseToken = crypto.randomUUID();
  if (!(await rpc(db, "worker_acquire_token", { token: leaseToken })))
    return Response.json({ busy: true });
  let processed = 0;
  try {
    const queues = [
      ...(outboundEnabled
        ? ["reply"]
        : humanRepliesEnabled
          ? ["human_reply"]
          : []),
      ...(campaignsEnabled ? ["campaign"] : []),
    ];
    for (const queueKind of queues)
      for (let i = 0; i < 2; i++) {
        const kind = queueKind === "campaign" ? "campaign" : "reply";
        const job = await rpc(db, "claim_delivery_owned", {
          kind: queueKind,
          token: leaseToken,
        });
        if (!job || job.skipped || job.blocked) break;
        let outcome = "uncertain",
          external: string | null = null,
          reason: string | null = null;
        let dispatched = false;
        try {
          const payload =
            kind === "campaign"
              ? templatePayload(
                  job.template,
                  await campaignVariables(
                    db,
                    job.organization_id,
                    job.connection_id,
                    job.template,
                    job.variables,
                  ),
                  job.to,
                )
              : await chatOutgoingPayload(
                  db,
                  job.organization_id,
                  job.connection_id,
                  job.phone_number_id,
                  job.to,
                  job.content,
                  job.conversation_id,
                );
          if (
            !(await rpc(db, "delivery_ready", {
              kind,
              job: job.id,
              token: job.token,
            }))
          )
            throw new SafeError(
              "Controle, autorização ou reserva do envio mudou durante a preparação.",
            );
          dispatched = true;
          external = await graphSend(
            db,
            job.organization_id,
            job.connection_id,
            job.phone_number_id,
            payload,
          );
          outcome = "sent";
        } catch (error) {
          outcome =
            !dispatched ||
            error instanceof SafeError ||
            (error instanceof Error && error.message.startsWith("Preencha"))
              ? "failed"
              : "uncertain";
          reason =
            error instanceof SafeError
              ? error.message
              : "Resultado não confirmado. Não foi repetido automaticamente.";
        }
        await rpc(db, "finish_delivery", {
          kind,
          job: job.id,
          token: job.token,
          outcome,
          external,
          reason,
        });
        processed++;
      }
    if (!outboundEnabled) return Response.json({ processed });
    const conversation = await rpc(db, "claim_ai_owned", { token: leaseToken });
    if (conversation) {
      const { data: agent } = await db
        .from("ai_agents")
        .select("*")
        .eq("organization_id", conversation.organization_id)
        .eq("id", conversation.agent_id)
        .single();
      const { data: messages } = await db
        .from("messages")
        .select("direction,content,type")
        .eq("organization_id", conversation.organization_id)
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: false })
        .limit(20);
      try {
        const history = (messages ?? []).reverse().map((m) => ({
          role: m.direction === "inbound" ? "user" : "assistant",
          content: String(
            m.content?.text?.body ??
              m.content?.text ??
              `[Mensagem ${m.type}; conteúdo não transcrito]`,
          ),
        }));
        const result = await generate(db, agent!, history, conversation.id);
        await rpc(db, "complete_ai", {
          org: conversation.organization_id,
          conversation: conversation.id,
          expected_version: conversation.control_version,
          response: result.reply,
          handoff: result.handoff,
        });
      } catch {
        await rpc(db, "complete_ai", {
          org: conversation.organization_id,
          conversation: conversation.id,
          expected_version: conversation.control_version,
          response: null,
          handoff: true,
        });
        await db.from("audit_logs").insert({
          organization_id: conversation.organization_id,
          action: "ai.handoff_error",
          entity_type: "conversation",
          entity_id: conversation.id,
        });
      }
    }
    return Response.json({ processed });
  } catch {
    return Response.json(
      {
        error:
          "Processamento interrompido. Envios sem confirmação não serão repetidos.",
      },
      { status: 500 },
    );
  } finally {
    await rpc(db, "worker_release_token", { token: leaseToken });
  }
}
if (import.meta.main) Deno.serve(handler);
