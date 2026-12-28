import { handler } from "./index.ts";
import { encryptSecret } from "../_shared/security.ts";
import {
  assertEvolutionReadPath,
  authorizedEvolutionInstance,
  evolutionEligibility,
  evolutionConnectionMetadata,
  validatedEvolutionVersion,
  assertEvolutionMetaIdentity,
} from "../_shared/evolution.ts";
function assert(v: unknown, message = "Assertion failed"): asserts v {
  if (!v) throw new Error(message);
}
function rejects(fn: () => unknown) {
  let failed = false;
  try {
    fn();
  } catch {
    failed = true;
  }
  assert(failed);
}
const official = {
  name: "official",
  integration: "WHATSAPP-BUSINESS",
  number: "123456",
  businessId: "987654",
  ownerJid: "5511999999999@s.whatsapp.net",
  connectionStatus: "open",
  token: "provider-secret-never-return",
  Proxy: { password: "private" },
};
Deno.test("Evolution: versão exata revisada, sem aceitar drift", () => {
  for (const version of ["2.3.7", "2.4.0"])
    assert(validatedEvolutionVersion({ version }, version) === version);
  rejects(() => validatedEvolutionVersion({ version: "2.3.8" }, "2.3.7"));
  rejects(() => validatedEvolutionVersion({ version: "2.3.7" }, undefined));
});
Deno.test(
  "Evolution: metadados por nome exato sem token ou integrações aninhadas",
  () => {
    const selected = authorizedEvolutionInstance(
      [official, { ...official, name: "other" }],
      "official",
    );
    assert(!JSON.stringify(selected).includes("secret"));
    assert(!("Proxy" in selected));
    const row = evolutionConnectionMetadata(selected, "org", "2.3.7");
    assert(
      row.phone_number_id === "123456" &&
        row.phone === "5511999999999" &&
        row.waba_id === "987654",
    );
    rejects(() =>
      authorizedEvolutionInstance([official, official], "official"),
    );
    rejects(() => authorizedEvolutionInstance([official], "missing"));
    rejects(() =>
      authorizedEvolutionInstance({ instance: official }, "official"),
    );
    const legacy = authorizedEvolutionInstance(
      [{ ...official, integration: "WHATSAPP-BAILEYS" }],
      "official",
    );
    assert(evolutionEligibility([selected, legacy]).official.length === 1);
    rejects(() => evolutionConnectionMetadata(legacy, "org", "2.3.7"));
    assertEvolutionMetaIdentity(selected, "123456", "987654");
    rejects(() => assertEvolutionMetaIdentity(selected, "999", "987654"));
    const optional = { ...selected, businessId: null };
    assertEvolutionMetaIdentity(optional, "123456", "987654");
    assert(
      !("waba_id" in evolutionConnectionMetadata(optional, "org", "2.3.7")),
      "Sync must preserve a previously verified WABA when provider omits it",
    );
  },
);
Deno.test("Evolution: somente rotas GET de consulta no adaptador", () => {
  assertEvolutionReadPath("/");
  assertEvolutionReadPath("/instance/fetchInstances?instanceName=official");
  for (const path of [
    "/instance/connect/official",
    "/instance/restart/official",
    "/instance/logout/official",
    "/instance/delete/official",
    "/message/sendText/official",
    "/webhook/set/official",
    "https://evil.invalid/",
    "//evil.invalid/",
    "/instance/fetchInstances?token=secret",
  ])
    rejects(() => assertEvolutionReadPath(path));
});
Deno.test(
  "gateway Evolution 2.3.7: utiliza credenciais do backend em GET autenticado; rejeita cadastro pelo navegador",
  async () => {
    const originalFetch = globalThis.fetch,
      originalDns = Deno.resolveDns;
    const keys = [
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "CREDENTIAL_ENCRYPTION_KEY",
      "EVOLUTION_ALLOWED_ORIGIN",
      "EVOLUTION_EXPECTED_VERSION",
      "EVOLUTION_READ_ONLY",
    ];
    const old = keys.map((k) => Deno.env.get(k));
    const values = [
      "https://supabase.invalid",
      "test-service-role",
      btoa("x".repeat(32)),
      "https://evolution.example.com",
      "2.3.7",
      "true",
    ];
    keys.forEach((k, i) => Deno.env.set(k, values[i]));
    Deno.resolveDns = ((_: string, type: string) =>
      Promise.resolve(
        type === "A" ? ["93.184.216.34"] : [],
      )) as typeof Deno.resolveDns;
    const stored = await encryptSecret(
      {
        url: "https://evolution.example.com",
        api_key: "test-api-key",
        instance_names: ["official"],
      },
      values[2],
    );
    let connectionRows: Record<string, unknown>[] = [];
    let denied = false,
      saved = 0,
      providerCalls = 0;
    globalThis.fetch = async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.includes("/auth/v1/user"))
        return Response.json({
          id: "22222222-2222-4222-8222-222222222222",
          role: "authenticated",
        });
      if (url.includes("/rest/v1/organization_members"))
        return Response.json({ role: "admin" });
      if (url.includes("/rpc/store_integration_secret")) {
        saved++;
        throw new Error("User endpoint must not store Evolution credentials");
      }
      if (url.includes("/rpc/load_integration_secret"))
        return Response.json(stored);
      if (url.includes("/rest/v1/connections")) {
        if (init?.method === "POST") {
          connectionRows = JSON.parse(String(init.body));
          return Response.json(null, { status: 201 });
        }
        return Response.json([
          {
            instance_name: "official",
            provider: "evolution",
            waba_id: "987654",
            phone_number_id: "123456",
          },
        ]);
      }
      if (url.includes("/rest/v1/audit_logs"))
        return Response.json(null, { status: 201 });
      if (url.startsWith("https://evolution.example.com")) {
        providerCalls++;
        assert(
          !init?.method || init.method === "GET",
          "No Evolution writes permitted",
        );
        assert(init?.redirect === "error");
        assert(new Headers(init?.headers).get("apikey") === "test-api-key");
        if (url.endsWith("/")) return Response.json({ version: "2.3.7" });
        assert(url.endsWith("/instance/fetchInstances?instanceName=official"));
        return denied
          ? Response.json({ error: "bad key" }, { status: 401 })
          : Response.json([official]);
      }
      throw new Error("Unexpected request");
    };
    const request = (action: string) =>
      new Request("https://edge.invalid/gateway", {
        method: "POST",
        headers: {
          authorization: "Bearer test-jwt",
          "content-type": "application/json",
        },
        body: JSON.stringify({
          action,
          organization_id: "11111111-1111-4111-8111-111111111111",
        }),
      });
    try {
      let response = await handler(request("evolution.test"));
      const body = await response.json();
      assert(
        response.status === 200 &&
          body.authenticated &&
          body.official_count === 1 &&
          saved === 0,
        JSON.stringify(body),
      );
      assert(!JSON.stringify(body).includes("provider-secret"));
      response = await handler(request("evolution.sync"));
      const synced = await response.json();
      assert(
        response.status === 200 && synced.count === 1,
        JSON.stringify(synced),
      );
      assert(
        connectionRows.length === 1 &&
          connectionRows[0].phone_number_id === "123456",
      );
      assert(
        !JSON.stringify(connectionRows).includes("provider-secret") &&
          !JSON.stringify(connectionRows).includes("Proxy"),
      );
      denied = true;
      response = await handler(request("evolution.test"));
      assert(response.status !== 200 && saved === 0);
      await response.body?.cancel();
      const calls = providerCalls;
      response = await handler(request("evolution.configure"));
      assert(response.status === 403 && calls === providerCalls && saved === 0);
      await response.body?.cancel();
      response = await handler(request("evolution.create"));
      assert(response.status === 403 && calls === providerCalls);
      await response.body?.cancel();
    } finally {
      globalThis.fetch = originalFetch;
      Deno.resolveDns = originalDns;
      keys.forEach((k, i) =>
        old[i] === undefined ? Deno.env.delete(k) : Deno.env.set(k, old[i]!),
      );
    }
  },
);
