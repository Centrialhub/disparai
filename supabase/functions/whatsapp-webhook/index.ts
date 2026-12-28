import { database, env, credentials } from "../_shared/runtime.ts";
import { verifyMetaSignature } from "../_shared/messaging.ts";
export async function handler(request: Request) {
  const url = new URL(request.url);
  const org = url.searchParams.get("organization_id");
  let app: { app_secret?: string; verify_token?: string } | null = null;
  if (org && /^[a-f0-9-]{36}$/i.test(org))
    try {
      app = await credentials(database(), org, "meta_app");
    } catch {
      /* fail closed below */
    }
  if (request.method === "GET") {
    if (
      (app?.verify_token ?? env("META_VERIFY_TOKEN")) &&
      url.searchParams.get("hub.mode") === "subscribe" &&
      url.searchParams.get("hub.verify_token") ===
        (app?.verify_token ?? env("META_VERIFY_TOKEN"))
    )
      return new Response(url.searchParams.get("hub.challenge") ?? "", {
        headers: { "Content-Type": "text/plain" },
      });
    return new Response("Verificação recusada", { status: 403 });
  }
  if (request.method !== "POST") return new Response(null, { status: 405 });
  const secret = app?.app_secret ?? env("META_APP_SECRET");
  if (!secret) return new Response("Webhook não configurado", { status: 503 });
  if (Number(request.headers.get("content-length") ?? 0) > 1000000)
    return new Response(null, { status: 413 });
  const raw = await request.text();
  if (raw.length > 1000000) return new Response(null, { status: 413 });
  if (
    !(await verifyMetaSignature(
      raw,
      request.headers.get("x-hub-signature-256"),
      secret,
    ))
  )
    return new Response("Assinatura inválida", { status: 401 });
  try {
    const data = JSON.parse(raw);
    if (data.object !== "whatsapp_business_account")
      return new Response(null, { status: 400 });
    const db = database();
    for (const entry of data.entry ?? [])
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (change.field !== "messages" || !value?.metadata?.phone_number_id)
          continue;
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(JSON.stringify(value)),
        );
        const event_id = Array.from(new Uint8Array(digest), (v) =>
          v.toString(16).padStart(2, "0"),
        ).join("");
        if (org) {
          const { data: connection } = await db
            .from("connections")
            .select("id")
            .eq("organization_id", org)
            .eq("phone_number_id", value.metadata.phone_number_id)
            .maybeSingle();
          if (!connection) continue;
        }
        const { error } = await db.rpc("ingest_whatsapp", {
          phone_id: value.metadata.phone_number_id,
          event_id,
          event: value,
        });
        if (error)
          return new Response("Persistência não confirmada", { status: 503 });
      }
    return new Response("EVENT_RECEIVED", { status: 200 });
  } catch {
    return new Response("Evento inválido ou não processado", { status: 400 });
  }
}
if (import.meta.main) Deno.serve(handler);
