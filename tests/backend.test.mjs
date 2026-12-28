import test from "node:test";
import assert from "node:assert/strict";
import {
  configureSupabaseBackend,
  gatewayDeploymentSource,
} from "../scripts/configure-supabase-backend.mjs";
import { PROJECT_REF } from "../scripts/provision-supabase.mjs";
const project = {
  ref: PROJECT_REF,
  name: "DISPARAI",
  status: "ACTIVE_HEALTHY",
};
const dummyToken = "unit-test-admin-placeholder";
function api({
  existingGateway = false,
  secretsExist = false,
  badProject = false,
} = {}) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, ...options });
    if (url.endsWith(`/v1/projects/${PROJECT_REF}`))
      return Response.json(
        badProject ? { ...project, name: "CentrialHub" } : project,
      );
    if (url.endsWith("/functions"))
      return Response.json(existingGateway ? [{ slug: "gateway" }] : []);
    if (url.endsWith("/secrets") && options.method === "GET")
      return Response.json(
        secretsExist
          ? [{ name: "CREDENTIAL_ENCRYPTION_KEY" }, { name: "ALLOWED_ORIGINS" }]
          : [],
      );
    if (url.endsWith("/secrets")) return new Response(null, { status: 201 });
    if (url.endsWith("/config/auth") && options.method === "GET")
      return Response.json({
        password_min_length: 12,
        site_url: "https://disparai.example.com",
        uri_allow_list: "https://disparai.example.com/recuperar-senha",
        mailer_autoconfirm: false,
      });
    if (url.endsWith("/config/auth")) return Response.json({});
    if (url.endsWith("/functions/deploy?slug=gateway"))
      return Response.json(
        { slug: "gateway", status: "ACTIVE", version: 1 },
        { status: 201 },
      );
    if (url.includes(".supabase.co/functions/"))
      return Response.json(
        {
          error: options.headers.Authorization
            ? "Sessão inválida."
            : "Autenticação necessária.",
        },
        { status: 401 },
      );
    throw new Error("Unexpected request");
  };
  return { calls, fetchImpl };
}
test("backend: modo plano nao usa credenciais nem faz chamadas", async () => {
  const mock = api();
  const result = await configureSupabaseBackend({ fetchImpl: mock.fetchImpl });
  assert.equal(result.mode, "plan");
  assert.equal(mock.calls.length, 0);
});
test("backend: nao altera projeto diferente e nao sobrescreve gateway existente", async () => {
  for (const flags of [{ badProject: true }, { existingGateway: true }]) {
    const mock = api(flags);
    await assert.rejects(
      configureSupabaseBackend({
        apply: true,
        token: dummyToken,
        fetchImpl: mock.fetchImpl,
      }),
    );
    assert.ok(mock.calls.every((c) => c.method === "GET"));
  }
});
test("backend: preserva chave existente e nunca encaminha PAT para endpoint publico", async () => {
  const mock = api({ secretsExist: true });
  const result = await configureSupabaseBackend({
    apply: true,
    token: dummyToken,
    fetchImpl: mock.fetchImpl,
  });
  assert.equal(result.rejectsUnauthenticated, true);
  assert.equal(result.minimumPasswordLength, 12);
  assert.ok(
    !mock.calls.some((c) => c.url.endsWith("/secrets") && c.method === "POST"),
  );
  assert.ok(
    mock.calls
      .filter((c) => c.url.includes(".supabase.co/"))
      .every((c) => c.headers.Authorization !== `Bearer ${dummyToken}`),
  );
  const patch = JSON.parse(mock.calls.find((c) => c.method === "PATCH").body);
  assert.equal(patch.password_min_length, 12);
  assert.ok(
    patch.uri_allow_list.includes(
      "https://disparai.example.com/recuperar-senha",
    ),
  );
  assert.equal(patch.mailer_autoconfirm, undefined);
});
test("backend: cria chave de 32 bytes sem inclui-la no resultado ou no codigo", async () => {
  const mock = api();
  const result = await configureSupabaseBackend({
    apply: true,
    token: dummyToken,
    fetchImpl: mock.fetchImpl,
  });
  const secretBody = JSON.parse(
    mock.calls.find((c) => c.url.endsWith("/secrets") && c.method === "POST")
      .body,
  );
  const key = secretBody.find(
    (s) => s.name === "CREDENTIAL_ENCRYPTION_KEY",
  ).value;
  assert.equal(Buffer.from(key, "base64").length, 32);
  assert.ok(!JSON.stringify(result).includes(key));
  assert.ok(!gatewayDeploymentSource().includes(key));
  assert.ok(!gatewayDeploymentSource().includes(dummyToken));
  assert.ok(!gatewayDeploymentSource().includes("../_shared/security.ts"));
  assert.ok(!gatewayDeploymentSource().includes("../_shared/evolution.ts"));
});
