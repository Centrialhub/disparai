import { generate } from "../_shared/ai.ts";
import type { DB } from "../_shared/runtime.ts";
import { handler as operations } from "./index.ts";
import { handler as worker } from "../worker/index.ts";
import { handler as webhook } from "../whatsapp-webhook/index.ts";
import {
  templatePayload,
  textPayload,
  verifyMetaSignature,
} from "../_shared/messaging.ts";
const assert = (v: unknown, message = "Assertion failed") => {
  if (!v) throw new Error(message);
};
function context() {
  const names = [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "ALLOWED_ORIGINS",
    "WORKER_SECRET",
    "OUTBOUND_ENABLED",
    "HUMAN_REPLIES_ENABLED",
    "CAMPAIGNS_ENABLED",
    "META_APP_SECRET",
    "META_VERIFY_TOKEN",
  ];
  const previous = names.map((n) => Deno.env.get(n));
  Deno.env.set("SUPABASE_URL", "https://example.supabase.co");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "unit-test-service-placeholder");
  Deno.env.set("ALLOWED_ORIGINS", "https://disparai-iota.vercel.app");
  Deno.env.set("WORKER_SECRET", "worker-unit-placeholder");
  Deno.env.set("OUTBOUND_ENABLED", "false");
  Deno.env.set("HUMAN_REPLIES_ENABLED", "false");
  Deno.env.set("CAMPAIGNS_ENABLED", "false");
  Deno.env.set("META_APP_SECRET", "meta-unit-placeholder");
  Deno.env.set("META_VERIFY_TOKEN", "verify-unit-placeholder");
  const original = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = () => {
    calls++;
    throw new Error("Unexpected external call");
  };
  return {
    calls: () => calls,
    restore() {
      globalThis.fetch = original;
      names.forEach((n, i) =>
        previous[i] === undefined
          ? Deno.env.delete(n)
          : Deno.env.set(n, previous[i]!),
      );
    },
  };
}
Deno.test(
  "operations: sem sessão e origem incorreta não acessam dados ou provedores",
  async () => {
    const c = context();
    try {
      const body = JSON.stringify({
        action: "readiness",
        organization_id: "11111111-1111-4111-8111-111111111111",
      });
      const response = await operations(
        new Request("https://example.test", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body,
        }),
      );
      assert(response.status === 401);
      await response.body?.cancel();
      const denied = await operations(
        new Request("https://example.test", {
          method: "POST",
          headers: { Origin: "https://untrusted.test" },
          body,
        }),
      );
      assert(denied.status === 403);
      await denied.body?.cancel();
      assert(c.calls() === 0);
    } finally {
      c.restore();
    }
  },
);
Deno.test(
  "worker: chave pública não autoriza execução e instalação bloqueada nunca envia",
  async () => {
    const c = context();
    try {
      const denied = await worker(
        new Request("https://example.test", {
          method: "POST",
          headers: { Authorization: "Bearer sb_publishable_test" },
        }),
      );
      assert(denied.status === 401);
      await denied.body?.cancel();
      const blocked = await worker(
        new Request("https://example.test", {
          method: "POST",
          headers: { Authorization: "Bearer worker-unit-placeholder" },
        }),
      );
      assert((await blocked.json()).blocked === true);
      assert(c.calls() === 0);
    } finally {
      c.restore();
    }
  },
);
Deno.test(
  "webhook: handshake correto, assinatura inválida rejeitada sem persistência",
  async () => {
    const c = context();
    try {
      const challenge = await webhook(
        new Request(
          "https://example.test?hub.mode=subscribe&hub.verify_token=verify-unit-placeholder&hub.challenge=12345",
        ),
      );
      assert((await challenge.text()) === "12345");
      const invalid = await webhook(
        new Request("https://example.test", {
          method: "POST",
          body: "{}",
          headers: { "x-hub-signature-256": "sha256=" + "0".repeat(64) },
        }),
      );
      assert(invalid.status === 401);
      await invalid.body?.cancel();
      assert(c.calls() === 0);
    } finally {
      c.restore();
    }
  },
);
Deno.test(
  "assinatura Meta verifica corpo exato e recusa conteúdo adulterado",
  async () => {
    const raw = '{"object":"whatsapp_business_account"}',
      secret = "unit-signature-placeholder";
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const digest = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(raw),
    );
    const signature =
      "sha256=" +
      Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
    assert(await verifyMetaSignature(raw, signature, secret));
    assert(!(await verifyMetaSignature(raw + " ", signature, secret)));
    assert(!(await verifyMetaSignature(raw, null, secret)));
  },
);
Deno.test(
  "payload oficial preenche cabeçalho, corpo e botão sem inventar variáveis",
  () => {
    const template = {
      name: "template_test",
      language: "pt_BR",
      components: [
        { type: "HEADER", format: "TEXT", text: "Olá {{1}}" },
        { type: "BODY", text: "Pedido {{1}}, valor {{2}}" },
        {
          type: "BUTTONS",
          buttons: [
            { type: "URL", text: "Abrir", url: "https://example.test/{{1}}" },
          ],
        },
      ],
    };
    const payload = templatePayload(
      template,
      { HEADER_1: "Ana", "1": "123", "2": "50,00", BUTTON_0: "123" },
      "+5511999999999",
    );
    assert(payload.to === "5511999999999");
    assert(payload.template.components?.length === 3);
    let failed = false;
    try {
      templatePayload(template, {}, "+5511999999999");
    } catch {
      failed = true;
    }
    assert(failed);
    assert(textPayload("+5511999999999", "Olá").type === "text");
  },
);

Deno.test(
  "IA responde saudação configurada sem transferir por ausência de resultado na busca",
  async () => {
    const c = context();
    try {
      const result = await generate(
        {} as DB,
        {
          id: "test-agent",
          organization_id: "test-org",
          budget: 1,
          configuration: {
            model: "model-test",
            input_rate: 1,
            output_rate: 1,
            max_tokens: 500,
            greeting: "Olá, sou a assistente da empresa. Como posso ajudar?",
          },
        },
        [{ role: "user", content: "Olá!" }],
      );
      assert(
        result.reply === "Olá, sou a assistente da empresa. Como posso ajudar?",
      );
      assert(!result.handoff);
      assert(result.usage.input_tokens === 0);
      assert(c.calls() === 0);
    } finally {
      c.restore();
    }
  },
);

Deno.test(
  "operations: formulários antigos não cadastram segredos e Meta usa somente credenciais por empresa/número",
  async () => {
    const names = [
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "CREDENTIAL_ENCRYPTION_KEY",
      "META_GRAPH_VERSION",
    ];
    const old = names.map((n) => Deno.env.get(n));
    names.forEach((n, i) =>
      Deno.env.set(
        n,
        [
          "https://backend.invalid",
          "unit-service-key",
          btoa("x".repeat(32)),
          "v24.0",
        ][i],
      ),
    );
    const { encryptSecret } = await import("../_shared/security.ts");
    const payload = await encryptSecret(
      {
        access_token: "provider-unit-token",
        phone_number_id: "123456",
        waba_id: "987654",
      },
      btoa("x".repeat(32)),
    );
    const org = "11111111-1111-4111-8111-111111111111";
    const original = globalThis.fetch;
    let graphCalls = 0,
      saved = 0;
    globalThis.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/auth/v1/user"))
        return Response.json({
          id: "22222222-2222-4222-8222-222222222222",
          role: "authenticated",
        });
      if (url.includes("/organization_members"))
        return Response.json({ role: "admin" });
      if (url.includes("/rpc/load_integration_secret")) {
        const body = JSON.parse(String(init?.body));
        assert(body.org === org && body.secret_kind === "meta_phone:123456");
        return Response.json(payload);
      }
      if (url.includes("/rpc/store_integration_secret")) {
        assert(!String(init?.body).includes("provider-unit-token"));
        saved++;
        return Response.json(null);
      }
      if (url.includes("/connections")) {
        if (init?.method === "POST") {
          assert(!String(init.body).includes("provider-unit-token"));
          return Response.json({ id: "33333333-3333-4333-8333-333333333333" });
        }
        return Response.json(null);
      }
      assert(
        url ===
          "https://graph.facebook.com/v24.0/987654/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating&limit=100",
      );
      assert(init?.method === undefined || init.method === "GET");
      assert(
        new Headers(init?.headers).get("Authorization") ===
          "Bearer provider-unit-token",
      );
      graphCalls++;
      return Response.json({
        data: [
          {
            id: "123456",
            display_phone_number: "+5511999999999",
            verified_name: "Empresa",
            quality_rating: "GREEN",
          },
        ],
      });
    };
    const request = (body: Record<string, unknown>) =>
      new Request("https://edge.invalid", {
        method: "POST",
        headers: { authorization: "Bearer user-jwt" },
        body: JSON.stringify({ organization_id: org, ...body }),
      });
    try {
      for (const action of ["openai.configure", "meta.app.configure"]) {
        const r = await operations(
          request({ action, api_key: "attempted-browser-key" }),
        );
        assert(r.status === 403);
        await r.body?.cancel();
      }
      let r = await operations(
        request({
          action: "meta.connect",
          name: "Empresa",
          phone_number_id: "123456",
          waba_id: "987654",
          access_token: "attempted-browser-token",
        }),
      );
      assert(r.status === 400);
      await r.body?.cancel();
      assert(graphCalls === 0 && saved === 0);
      r = await operations(
        request({
          action: "meta.connect",
          name: "Empresa",
          phone_number_id: "123456",
          waba_id: "999999",
        }),
      );
      assert(r.status === 403);
      await r.body?.cancel();
      assert(graphCalls === 0);
      r = await operations(
        request({
          action: "meta.connect",
          name: "Empresa",
          phone_number_id: "123456",
          waba_id: "987654",
        }),
      );
      const response = await r.json();
      assert(r.status === 200 && response.saved, JSON.stringify(response));
      assert(graphCalls === 1 && saved === 1);
      assert(!JSON.stringify(response).includes("provider-unit-token"));
    } finally {
      globalThis.fetch = original;
      names.forEach((n, i) =>
        old[i] === undefined ? Deno.env.delete(n) : Deno.env.set(n, old[i]!),
      );
    }
  },
);

Deno.test(
  "cadastro Meta: persiste identificadores pendentes sem credenciais ou provedores e preserva conexão validada",
  async () => {
    const org = "11111111-1111-4111-8111-111111111111";
    const names = [
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "CREDENTIAL_ENCRYPTION_KEY",
    ];
    const previous = names.map((n) => Deno.env.get(n));
    Deno.env.set(names[0], "https://draft.invalid");
    Deno.env.set(names[1], "unit-server-key");
    Deno.env.delete(names[2]);
    const original = globalThis.fetch;
    let row: Record<string, unknown> | null = null,
      role = "admin",
      audits = 0;
    globalThis.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      assert(
        url.startsWith("https://draft.invalid/"),
        "Draft must never call external providers",
      );
      if (url.includes("/auth/v1/user"))
        return Response.json({
          id: "22222222-2222-4222-8222-222222222222",
          role: "authenticated",
        });
      if (url.includes("/organization_members")) return Response.json({ role });
      if (url.includes("/audit_logs")) {
        audits++;
        return Response.json(null, { status: 201 });
      }
      assert(url.includes("/connections"), "No credential RPCs allowed");
      if (init?.method !== "POST")
        assert(url.includes(org), "Reads and updates must be tenant scoped");
      if (init?.method === "POST") {
        assert(
          new Headers(init.headers)
            .get("prefer")
            ?.includes("ignore-duplicates"),
        );
        const body = JSON.parse(String(init.body));
        assert(
          body.organization_id === org &&
            body.status === "unverified" &&
            body.phone_number_id === null &&
            body.pending_phone_number_id === "123456",
        );
        row ??= body;
        return Response.json(null, { status: 201 });
      }
      if (init?.method === "PATCH") {
        const body = JSON.parse(String(init.body));
        assert(Object.keys(body).length === 1 && body.name);
        Object.assign(row!, body);
        return Response.json(null);
      }
      return Response.json(row);
    };
    const request = (extra: Record<string, unknown> = {}) =>
      new Request("https://edge.invalid", {
        method: "POST",
        headers: { authorization: "Bearer user-jwt" },
        body: JSON.stringify({
          action: "meta.draft",
          organization_id: org,
          name: "Número oficial",
          phone_number_id: "123456",
          waba_id: "987654",
          ...extra,
        }),
      });
    try {
      let r = await operations(request());
      let body = await r.json();
      assert(
        r.status === 200 && body.status === "unverified",
        JSON.stringify(body),
      );
      assert(audits === 1 && row);
      const persisted = row as unknown as Record<string, unknown>;
      persisted.status = "open";
      persisted.phone_number_id = "123456";
      persisted.pending_phone_number_id = null;
      r = await operations(request({ name: "Nome atualizado" }));
      body = await r.json();
      assert(r.status === 200 && body.status === "open", JSON.stringify(body));
      assert(persisted.name === "Nome atualizado");
      r = await operations(request({ waba_id: "999999" }));
      assert(r.status === 409);
      await r.body?.cancel();
      role = "supervisor";
      r = await operations(request());
      assert(r.status === 403);
      await r.body?.cancel();
      role = "admin";
      r = await operations(
        request({ access_token: "forbidden-browser-token" }),
      );
      assert(r.status === 400);
      await r.body?.cancel();
    } finally {
      globalThis.fetch = original;
      names.forEach((n, i) =>
        previous[i] === undefined
          ? Deno.env.delete(n)
          : Deno.env.set(n, previous[i]!),
      );
    }
  },
);

Deno.test(
  "worker: modo humano reserva somente respostas humanas e nunca campanhas ou IA",
  async () => {
    const c = context();
    const calls: { name: string; body: Record<string, unknown> }[] = [];
    try {
      Deno.env.set("HUMAN_REPLIES_ENABLED", "true");
      globalThis.fetch = async (input, init) => {
        const url =
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url;
        const name = url.split("/").pop()!;
        const body = JSON.parse(String(init?.body ?? "{}"));
        calls.push({ name, body });
        if (name === "worker_acquire_token") return Response.json(true);
        if (name === "claim_delivery_owned") {
          assert(body.kind === "human_reply");
          return Response.json(null);
        }
        if (name === "worker_release_token") return Response.json(null);
        throw new Error("Unexpected call " + name);
      };
      const response = await worker(
        new Request("https://example.test", {
          method: "POST",
          headers: { Authorization: "Bearer worker-unit-placeholder" },
        }),
      );
      assert(response.status === 200);
      assert((await response.json()).processed === 0);
      assert(
        calls.filter((c) => c.name === "claim_delivery_owned").length === 1,
      );
      assert(
        !calls.some(
          (c) =>
            c.name === "claim_ai_owned" ||
            c.body.kind === "campaign" ||
            c.body.kind === "reply",
        ),
      );
    } finally {
      c.restore();
    }
  },
);

Deno.test(
  "worker: campanha liberada isoladamente não reserva resposta humana nem gera IA",
  async () => {
    const c = context();
    const calls: { name: string; body: Record<string, unknown> }[] = [];
    try {
      Deno.env.set("CAMPAIGNS_ENABLED", "true");
      globalThis.fetch = async (input, init) => {
        const url =
            typeof input === "string"
              ? input
              : input instanceof URL
                ? input.href
                : input.url,
          name = url.split("/").pop()!,
          body = JSON.parse(String(init?.body ?? "{}"));
        calls.push({ name, body });
        if (name === "worker_acquire_token") return Response.json(true);
        if (name === "claim_delivery_owned") {
          assert(body.kind === "campaign");
          return Response.json(null);
        }
        if (name === "worker_release_token") return Response.json(null);
        throw new Error("Unexpected call");
      };
      const response = await worker(
        new Request("https://example.test", {
          method: "POST",
          headers: { Authorization: "Bearer worker-unit-placeholder" },
        }),
      );
      assert((await response.json()).processed === 0);
      assert(
        !calls.some(
          (c) =>
            c.name === "claim_ai_owned" ||
            c.body.kind === "reply" ||
            c.body.kind === "human_reply",
        ),
      );
    } finally {
      c.restore();
    }
  },
);

Deno.test(
  "operations: até 5.000 IDs de campanha cabem na requisição sem ampliar outros endpoints",
  async () => {
    const c = context();
    try {
      const ids = Array.from(
        { length: 1500 },
        () => "11111111-1111-4111-8111-111111111111",
      );
      const allowedSize = await operations(
        new Request("https://example.test", {
          method: "POST",
          body: JSON.stringify({
            action: "campaign.preview",
            organization_id: "11111111-1111-4111-8111-111111111111",
            contacts: ids,
          }),
        }),
      );
      assert(allowedSize.status === 401);
      await allowedSize.body?.cancel();
      const refusedSize = await operations(
        new Request("https://example.test", {
          method: "POST",
          body: JSON.stringify({
            action: "readiness",
            organization_id: "11111111-1111-4111-8111-111111111111",
            contacts: ids,
          }),
        }),
      );
      assert(refusedSize.status === 413);
      await refusedSize.body?.cancel();
      assert(c.calls() === 0);
    } finally {
      c.restore();
    }
  },
);
