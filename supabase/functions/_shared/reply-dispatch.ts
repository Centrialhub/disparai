import { chatOutgoingPayload } from "./chat-media.ts";
import { env, graphSend, rpc, SafeError, type DB } from "./runtime.ts";
export async function dispatchManualReply(
  db: DB,
  org: string,
  message: string,
  actor: string,
) {
  if (
    env("OUTBOUND_ENABLED") !== "true" &&
    env("HUMAN_REPLIES_ENABLED") !== "true"
  )
    throw new SafeError(
      "Respostas manuais ainda não estão habilitadas nesta conta.",
      503,
    );
  const job = await rpc(db, "claim_human_reply", { org, message, actor });
  if (job.claimed !== true)
    return {
      message_id: message,
      status: job.status,
      busy: job.busy === true,
      ...(job.reason ? { reason: job.reason } : {}),
    };
  let dispatched = false,
    outcome = "uncertain",
    external: string | null = null,
    reason: string | null = null;
  try {
    const payload = await chatOutgoingPayload(
      db,
      org,
      job.connection_id,
      job.phone_number_id,
      job.to,
      job.content,
      job.conversation_id,
    );
    if (
      !(await rpc(db, "delivery_ready", {
        kind: "reply",
        job: job.id,
        token: job.token,
      }))
    )
      throw new SafeError("O controle da conversa mudou antes do envio.");
    dispatched = true;
    external = await graphSend(
      db,
      org,
      job.connection_id,
      job.phone_number_id,
      payload,
    );
    outcome = "sent";
  } catch (error) {
    outcome =
      !dispatched || error instanceof SafeError ? "failed" : "uncertain";
    reason =
      error instanceof SafeError
        ? error.message
        : "Resultado não confirmado. Não foi repetido automaticamente.";
  }
  await rpc(db, "finish_delivery", {
    kind: "reply",
    job: job.id,
    token: job.token,
    outcome,
    external,
    reason,
  });
  return {
    message_id: message,
    status: outcome,
    ...(reason ? { reason } : {}),
  };
}
