import { z } from "npm:zod@4.6.7";
import {
  database,
  env,
  saveCredentials,
  SafeError,
} from "../_shared/runtime.ts";
import { prepareImage } from "../_shared/media.ts";
import { trustedEvolutionOrigin } from "../_shared/security.ts";
const id = z.string().regex(/^\d{1,30}$/);
const secret = z.string().min(10).max(4096);
const provisionSchema = z
  .object({
    organization_id: z.uuid(),
    integration: z.discriminatedUnion("provider", [
      z
        .object({
          provider: z.literal("evolution"),
          config: z
            .object({
              url: z.url(),
              api_key: z.string().min(1).max(4096),
              instance_names: z
                .array(z.string().regex(/^[\w.-]{1,100}$/))
                .min(1)
                .max(100),
            })
            .strict(),
        })
        .strict(),
      z
        .object({
          provider: z.literal("meta-number"),
          config: z
            .object({ access_token: secret, phone_number_id: id, waba_id: id })
            .strict(),
        })
        .strict(),
      z
        .object({
          provider: z.literal("meta-app"),
          config: z
            .object({
              app_secret: secret,
              verify_token: z.string().min(16).max(512),
              graph_version: z.string().regex(/^v\d+\.0$/),
            })
            .strict(),
        })
        .strict(),
      z
        .object({
          provider: z.literal("openai"),
          config: z.object({ api_key: secret }).strict(),
        })
        .strict(),
    ]),
  })
  .strict();
const inputSchema = z.union([
  provisionSchema,
  z
    .object({
      organization_id: z.uuid(),
      media: z
        .object({ connection_id: z.uuid(), storage_path: z.string().max(240) })
        .strict(),
    })
    .strict(),
]);
async function authorized(request: Request) {
  const expected = env("INTEGRATION_ADMIN_SECRET");
  const supplied = request.headers.get("authorization");
  if (!expected || !supplied || supplied.length > 8192) return false;
  const encoder = new TextEncoder();
  const [a, b] = await Promise.all(
    [`Bearer ${expected}`, supplied].map(
      async (value) =>
        new Uint8Array(
          await crypto.subtle.digest("SHA-256", encoder.encode(value)),
        ),
    ),
  );
  let difference = 0;
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}
// Server-to-server only. Dedicated private token; user JWTs and browser origins are rejected.
export async function handler(request: Request) {
  const respond = (body: unknown, status = 200) =>
    Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
  if (request.headers.has("origin"))
    return respond(
      { error: "Operação administrativa disponível somente no backend." },
      403,
    );
  if (request.method !== "POST")
    return respond({ error: "Método inválido." }, 405);
  if (!(await authorized(request)))
    return respond({ error: "Não autorizado." }, 401);
  try {
    const raw = await request.text();
    if (raw.length > 32000)
      throw new SafeError("Requisição excede o limite.", 413);
    const input = inputSchema.parse(JSON.parse(raw));
    const db = database();
    const { data: org, error } = await db
      .from("organizations")
      .select("id")
      .eq("id", input.organization_id)
      .maybeSingle();
    if (error || org?.id !== input.organization_id)
      throw new SafeError("Empresa de destino não encontrada.", 404);
    if ("media" in input) {
      const image = await prepareImage(
        db,
        input.organization_id,
        input.media.connection_id,
        input.media.storage_path,
      );
      return respond({
        prepared: true,
        asset_id: image.id,
        storage_path: image.storage_path,
        mime_type: image.mime_type,
        file_size: image.file_size,
      });
    }
    const integration = input.integration;
    if (integration.provider === "evolution") {
      try {
        trustedEvolutionOrigin(
          integration.config.url,
          env("EVOLUTION_ALLOWED_ORIGIN"),
        );
      } catch {
        throw new SafeError("Origem Evolution não autorizada.");
      }
    }
    const kind =
      integration.provider === "meta-number"
        ? "meta_phone:" + integration.config.phone_number_id
        : integration.provider === "meta-app"
          ? "meta_app"
          : integration.provider;
    await saveCredentials(db, input.organization_id, kind, integration.config);
    const { error: auditError } = await db.from("audit_logs").insert({
      organization_id: input.organization_id,
      action: "integration.backend.provision",
      entity_type: "integration",
      metadata: { provider: integration.provider },
    });
    if (auditError)
      throw new SafeError(
        "Persistência concluída; auditoria não confirmada. Verifique antes de repetir.",
        409,
      );
    return respond({
      stored: true,
      provider: integration.provider,
      validated: false,
    });
  } catch (error) {
    return respond(
      {
        error:
          error instanceof SafeError
            ? error.message
            : error instanceof z.ZodError
              ? "Configuração administrativa inválida."
              : "Configuração não confirmada. Consulte o estado antes de repetir.",
      },
      error instanceof SafeError ? error.status : 400,
    );
  }
}
if (import.meta.main) Deno.serve(handler);
