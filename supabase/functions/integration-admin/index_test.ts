import { handler } from "./index.ts";
import { decryptSecret } from "../_shared/security.ts";
const org = "11111111-1111-4111-8111-111111111111";
function assert(v: unknown, message = "Assertion failed"): asserts v {
  if (!v) throw new Error(message);
}
Deno.test(
  "admin integrações: rejeita navegador, JWT de usuário e requisições sem chave sem acessar dados",
  async () => {
    const previous = Deno.env.get("INTEGRATION_ADMIN_SECRET");
    Deno.env.set("INTEGRATION_ADMIN_SECRET", "unit-backend-only-key");
    const fetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = () => {
      calls++;
      throw new Error("Unexpected request");
    };
    try {
      for (const [headers, status] of [
        [
          {
            authorization: "Bearer unit-backend-only-key",
            origin: "https://disparai-iota.vercel.app",
          },
          403,
        ],
        [{ authorization: "Bearer user-jwt" }, 401],
        [{}, 401],
      ] as const) {
        const r = await handler(
          new Request("https://edge.invalid", {
            method: "POST",
            headers,
            body: "{}",
          }),
        );
        assert(r.status === status);
        assert(!r.headers.has("access-control-allow-origin"));
        await r.body?.cancel();
      }
      assert(calls === 0);
    } finally {
      globalThis.fetch = fetch;
      previous === undefined
        ? Deno.env.delete("INTEGRATION_ADMIN_SECRET")
        : Deno.env.set("INTEGRATION_ADMIN_SECRET", previous);
    }
  },
);
Deno.test(
  "admin integrações: criptografa por empresa, não consulta provedores e não retorna segredos",
  async () => {
    const names = [
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "INTEGRATION_ADMIN_SECRET",
      "CREDENTIAL_ENCRYPTION_KEY",
      "EVOLUTION_ALLOWED_ORIGIN",
    ];
    const old = names.map((n) => Deno.env.get(n)),
      values = [
        "https://db.invalid",
        "unit-service-key",
        "unit-backend-only-key",
        btoa("x".repeat(32)),
        "https://evolution.example.com",
      ];
    names.forEach((n, i) => Deno.env.set(n, values[i]));
    const previous = globalThis.fetch;
    let stored: Record<string, unknown> = {},
      audited = false,
      missing = false;
    globalThis.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      assert(
        url.startsWith("https://db.invalid/"),
        "No external provider requests",
      );
      if (url.includes("/rest/v1/organizations")) {
        assert(url.includes(org));
        return Response.json(missing ? null : { id: org });
      }
      if (url.includes("/rpc/store_integration_secret")) {
        stored = JSON.parse(String(init?.body));
        return Response.json(null);
      }
      if (url.includes("/rest/v1/audit_logs")) {
        assert(!String(init?.body).includes("provider-unit-secret"));
        audited = true;
        return Response.json(null, { status: 201 });
      }
      throw new Error("Unexpected request");
    };
    const request = (integration: unknown) =>
      new Request("https://edge.invalid", {
        method: "POST",
        headers: {
          authorization: "Bearer unit-backend-only-key",
          "content-type": "application/json",
        },
        body: JSON.stringify({ organization_id: org, integration }),
      });
    try {
      const configs = [
        {
          provider: "evolution",
          config: {
            url: "https://evolution.example.com",
            api_key: "provider-unit-secret",
            instance_names: ["official"],
          },
        },
        {
          provider: "meta-number",
          config: {
            access_token: "provider-unit-secret",
            phone_number_id: "123456",
            waba_id: "987654",
          },
        },
        {
          provider: "meta-app",
          config: {
            app_secret: "provider-unit-secret",
            verify_token: "provider-unit-secret",
            graph_version: "v24.0",
          },
        },
        { provider: "openai", config: { api_key: "provider-unit-secret" } },
      ];
      for (const integration of configs) {
        const r = await handler(request(integration));
        const body = await r.json();
        assert(
          r.status === 200 && body.stored && !body.validated,
          JSON.stringify(body),
        );
        assert(stored.org === org && audited);
        assert(!JSON.stringify(stored).includes("provider-unit-secret"));
        const decrypted = await decryptSecret(
          stored.payload as Parameters<typeof decryptSecret>[0],
          values[3],
        );
        assert(
          JSON.stringify(decrypted) === JSON.stringify(integration.config),
        );
        assert(!JSON.stringify(body).includes("provider-unit-secret"));
      }
      stored = {};
      missing = true;
      const r = await handler(request(configs[0]));
      assert(r.status === 404);
      await r.body?.cancel();
      assert(!stored.payload);
    } finally {
      globalThis.fetch = previous;
      names.forEach((n, i) =>
        old[i] === undefined ? Deno.env.delete(n) : Deno.env.set(n, old[i]!),
      );
    }
  },
);
