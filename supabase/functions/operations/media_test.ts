import {
  imageMime,
  assertMediaPath,
  prepareImage,
  campaignVariables,
  IMAGE_MAX_BYTES,
} from "../_shared/media.ts";
import { database } from "../_shared/runtime.ts";
import { encryptSecret } from "../_shared/security.ts";
import { templatePayload } from "../_shared/messaging.ts";
import { handler as worker } from "../worker/index.ts";
function assert(v: unknown, m = "Assertion failed"): asserts v {
  if (!v) throw new Error(m);
}
function reject(fn: () => unknown) {
  let failed = false;
  try {
    fn();
  } catch {
    failed = true;
  }
  assert(failed);
}
const org = "11111111-1111-4111-8111-111111111111",
  connection = "22222222-2222-4222-8222-222222222222",
  asset = "33333333-3333-4333-8333-333333333333",
  path = org + "/campaigns/" + asset + ".jpg";
Deno.test(
  "imagens: JPEG/PNG reais por assinatura, tamanho limitado e caminho da mesma empresa",
  () => {
    assert(imageMime(new Uint8Array([255, 216, 255, 0])) === "image/jpeg");
    assert(
      imageMime(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])) ===
        "image/png",
    );
    reject(() => imageMime(new TextEncoder().encode("<svg/>")));
    reject(() => imageMime(new Uint8Array(IMAGE_MAX_BYTES + 1)));
    reject(() => assertMediaPath("https://example.com/image.jpg", org));
    reject(() => assertMediaPath(path, "other-company"));
    assertMediaPath(path, org);
  },
);
Deno.test(
  "template de imagem: header oficial com media ID, botão e texto; imagem ausente não produz envio",
  () => {
    const template = {
      name: "oferta",
      language: "pt_BR",
      components: [
        { type: "HEADER", format: "IMAGE" },
        { type: "BODY", text: "Olá {{1}}" },
        { type: "BUTTONS", buttons: [{ type: "QUICK_REPLY", text: "Quero" }] },
      ],
    };
    const result = templatePayload(
      template,
      { HEADER_MEDIA_ID: "123456", "1": "Ana" },
      "+5511999999999",
    );
    assert(result.template.components?.length === 3);
    assert(JSON.stringify(result).includes('"image":{"id":"123456"}'));
    assert(JSON.stringify(result).includes("quick_reply"));
    reject(() => templatePayload(template, { "1": "Ana" }, "+5511999999999"));
    reject(() =>
      templatePayload(
        template,
        { HEADER_MEDIA_ID: "https://unsafe/", "1": "Ana" },
        "+5511999999999",
      ),
    );
  },
);
Deno.test(
  "preparação: upload privado, token somente na Meta, cache vinculado a empresa/número e rejeição cruzada",
  async () => {
    const names = [
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "CREDENTIAL_ENCRYPTION_KEY",
        "META_GRAPH_VERSION",
      ],
      old = names.map((n) => Deno.env.get(n));
    const values = [
      "https://media.invalid",
      "unit-service",
      btoa("x".repeat(32)),
      "v27.0",
    ];
    names.forEach((n, i) => Deno.env.set(n, values[i]));
    const cipher = await encryptSecret(
      { access_token: "unit-private-meta-token", phone_number_id: "123456" },
      values[2],
    );
    const previous = globalThis.fetch;
    let media: Record<string, unknown> | null = null,
      uploads = 0;
    globalThis.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith("https://graph.facebook.com/")) {
        assert(url === "https://graph.facebook.com/v27.0/123456/media");
        assert(init?.method === "POST" && init.body instanceof FormData);
        assert(
          new Headers(init.headers).get("Authorization") ===
            "Bearer unit-private-meta-token",
        );
        assert((init.body.get("file") as File).type === "image/jpeg");
        uploads++;
        return Response.json({ id: "999999" });
      }
      assert(url.startsWith("https://media.invalid/"));
      if (url.includes("/storage/v1/object/"))
        return new Response(new Uint8Array([255, 216, 255, 0]), {
          headers: { "content-type": "image/jpeg" },
        });
      if (url.includes("/connections"))
        return Response.json({
          id: connection,
          status: "open",
          phone_number_id: "123456",
        });
      if (url.includes("/rpc/load_integration_secret"))
        return Response.json(cipher);
      assert(url.includes("/campaign_media"));
      if (init?.method === "POST") {
        media = { ...JSON.parse(String(init.body)), id: asset };
        assert(!String(init.body).includes("unit-private-meta-token"));
        return Response.json(media);
      }
      return Response.json(
        url.includes(org) && url.includes(connection) ? media : null,
      );
    };
    try {
      const row = await prepareImage(database(), org, connection, path);
      assert(
        row.id === asset && row.provider_media_id === "999999" && uploads === 1,
      );
      const vars = await campaignVariables(
        database(),
        org,
        connection,
        { components: [{ type: "HEADER", format: "IMAGE" }] },
        { HEADER_MEDIA_ASSET: asset },
      );
      assert(vars.HEADER_MEDIA_ID === "999999" && uploads === 1);
      let rejected = false;
      try {
        await campaignVariables(
          database(),
          "44444444-4444-4444-8444-444444444444",
          connection,
          { components: [{ type: "HEADER", format: "IMAGE" }] },
          { HEADER_MEDIA_ASSET: asset },
        );
      } catch {
        rejected = true;
      }
      assert(rejected);
      rejected = false;
      try {
        await campaignVariables(
          database(),
          org,
          connection,
          { components: [{ type: "HEADER", format: "IMAGE" }] },
          { HEADER_MEDIA_ID: "999999" },
        );
      } catch {
        rejected = true;
      }
      assert(rejected);
    } finally {
      globalThis.fetch = previous;
      names.forEach((n, i) =>
        old[i] === undefined ? Deno.env.delete(n) : Deno.env.set(n, old[i]!),
      );
    }
  },
);
Deno.test(
  "worker: pausa ou reserva vencida após preparar a imagem impede POST de mensagem",
  async () => {
    const names = [
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "WORKER_SECRET",
        "OUTBOUND_ENABLED",
      ],
      old = names.map((n) => Deno.env.get(n));
    ["https://worker.invalid", "unit-service", "unit-worker", "true"].forEach(
      (v, i) => Deno.env.set(names[i], v),
    );
    const previous = globalThis.fetch;
    let claimed = false,
      finished = false;
    globalThis.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      assert(
        url.startsWith("https://worker.invalid/"),
        "No provider messages may be sent",
      );
      if (url.includes("/campaign_media"))
        return Response.json({
          id: asset,
          provider_media_id: "999999",
          expires_at: new Date(Date.now() + 60000).toISOString(),
        });
      const name = url.split("/").pop();
      const body = JSON.parse(String(init?.body));
      if (name === "worker_acquire_token") return Response.json(true);
      if (name === "claim_delivery_owned") {
        if (body.kind === "reply" || claimed) return Response.json(null);
        claimed = true;
        return Response.json({
          id: asset,
          token: asset,
          organization_id: org,
          connection_id: connection,
          phone_number_id: "123456",
          to: "+5511999999999",
          template: {
            name: "image",
            language: "pt_BR",
            components: [{ type: "HEADER", format: "IMAGE" }],
          },
          variables: { HEADER_MEDIA_ASSET: asset },
        });
      }
      if (name === "delivery_ready") return Response.json(false);
      if (name === "finish_delivery") {
        assert(body.outcome === "failed");
        finished = true;
        return Response.json(null);
      }
      if (name === "claim_ai_owned" || name === "worker_release_token")
        return Response.json(null);
      throw new Error("Unexpected operation");
    };
    try {
      const r = await worker(
        new Request("https://edge.invalid", {
          method: "POST",
          headers: { authorization: "Bearer unit-worker" },
          body: "{}",
        }),
      );
      assert(r.status === 200 && finished);
      await r.body?.cancel();
    } finally {
      globalThis.fetch = previous;
      names.forEach((n, i) =>
        old[i] === undefined ? Deno.env.delete(n) : Deno.env.set(n, old[i]!),
      );
    }
  },
);
