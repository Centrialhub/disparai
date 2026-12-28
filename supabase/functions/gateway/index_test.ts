import { handler } from "./index.ts";
const org = "11111111-1111-4111-8111-111111111111";
// Isolated test-process configuration; these are deliberately invalid provider credentials.
Deno.env.set("SUPABASE_URL", "https://supabase.invalid");
Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "unit-test-placeholder");
Deno.env.set("ALLOWED_ORIGINS", "https://app.example.com");
Deno.env.delete("CREDENTIAL_ENCRYPTION_KEY");
function assert(value: unknown, message: string) {
  if (!value) throw new Error(message);
}
function req(body: unknown, headers: Record<string, string> = {}) {
  return new Request("https://edge.example.com/gateway", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}
const input = { action: "evolution.sync", organization_id: org };
Deno.test(
  "gateway: origem não autorizada é rejeitada sem chamar provedores",
  async () => {
    const r = await handler(req(input, { origin: "https://evil.example.com" }));
    assert(r.status === 403, "Expected 403");
    assert(
      !r.headers.has("Access-Control-Allow-Origin"),
      "CORS must not allow evil origin",
    );
    await r.body?.cancel();
  },
);
Deno.test(
  "gateway: preflight autoriza somente a origem configurada",
  async () => {
    const r = await handler(
      new Request("https://edge.example.com/gateway", {
        method: "OPTIONS",
        headers: { origin: "https://app.example.com" },
      }),
    );
    assert(r.status === 204, "Expected 204");
    assert(
      r.headers.get("Access-Control-Allow-Origin") ===
        "https://app.example.com",
      "Expected exact origin",
    );
  },
);
Deno.test("gateway: exige POST e Bearer JWT", async () => {
  const a = await handler(new Request("https://edge.example.com/gateway"));
  assert(a.status === 405, "Expected 405");
  await a.body?.cancel();
  const b = await handler(req(input));
  assert(b.status === 401, "Expected 401");
  await b.body?.cancel();
});
async function withAuth(member: unknown, run: () => Promise<void>) {
  const previous = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    const path = String(url instanceof Request ? url.url : url);
    if (path.startsWith("https://supabase.invalid/auth/v1/user"))
      return Response.json({
        id: "22222222-2222-4222-8222-222222222222",
        aud: "authenticated",
        role: "authenticated",
        email: "test@example.invalid",
      });
    if (
      path.startsWith("https://supabase.invalid/rest/v1/organization_members")
    )
      return Response.json(member);
    throw new Error("Unexpected network operation in authorization test");
  };
  try {
    await run();
    assert(calls > 0, "getUser must verify JWT");
  } finally {
    globalThis.fetch = previous;
  }
}
Deno.test("gateway: papel atendente não gerencia integrações", async () => {
  await withAuth({ role: "attendant" }, async () => {
    const r = await handler(req(input, { authorization: "Bearer test-jwt" }));
    assert(r.status === 403, "Expected role denial");
    await r.body?.cancel();
  });
});
Deno.test(
  "gateway: usuário sem vínculo não acessa empresa solicitada",
  async () => {
    await withAuth(null, async () => {
      const r = await handler(req(input, { authorization: "Bearer test-jwt" }));
      assert(r.status === 403, "Expected tenant denial");
      await r.body?.cancel();
    });
  },
);
Deno.test(
  "gateway: admin sem chave mestra recebe bloqueio de configuração",
  async () => {
    await withAuth({ role: "admin" }, async () => {
      const r = await handler(req(input, { authorization: "Bearer test-jwt" }));
      assert(r.status === 503, "Expected missing credential-encryption setup");
      await r.body?.cancel();
    });
  },
);
Deno.test(
  "gateway: não aceita ações herdadas ou campos inválidos",
  async () => {
    await withAuth({ role: "admin" }, async () => {
      for (const body of [
        { action: "constructor", organization_id: org },
        { action: "evolution.sync", organization_id: "other-org" },
      ]) {
        const r = await handler(
          req(body, { authorization: "Bearer test-jwt" }),
        );
        assert(r.status === 400, "Expected validation failure");
        await r.body?.cancel();
      }
    });
  },
);
