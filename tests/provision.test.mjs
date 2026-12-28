import test from "node:test";
import assert from "node:assert/strict";
import {
  PROJECT_REF,
  provisionSupabase,
  adminTokenFromEnvironment,
} from "../scripts/provision-supabase.mjs";
const project = {
  ref: PROJECT_REF,
  name: "DISPARAI",
  status: "ACTIVE_HEALTHY",
};
function fakeApi(responses) {
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({
      url,
      ...options,
      body: options.body ? JSON.parse(options.body) : undefined,
    });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    if (next === undefined) throw new Error("Unexpected request");
    return Response.json(next.body ?? next, { status: next.httpStatus ?? 200 });
  };
  return { calls, fetchImpl };
}
test("plano nao utiliza credenciais nem faz requisicoes", async () => {
  const api = fakeApi([]);
  const result = await provisionSupabase({ fetchImpl: api.fetchImpl });
  assert.equal(result.mode, "plan");
  assert.equal(result.tables, 30);
  assert.equal(api.calls.length, 0);
});
test("recusa chave administrativa ausente antes de qualquer rede", async () => {
  const api = fakeApi([]);
  await assert.rejects(
    provisionSupabase({ apply: true, fetchImpl: api.fetchImpl }),
    /SUPABASE_ACCESS_TOKEN/,
  );
  assert.equal(api.calls.length, 0);
});
test("recusa outro projeto antes de consultar ou alterar tabelas", async () => {
  const api = fakeApi([{ ...project, ref: "anotherprojectrefxxxx" }]);
  await assert.rejects(
    provisionSupabase({
      apply: true,
      token: "unit-test-only",
      fetchImpl: api.fetchImpl,
    }),
    /nao e o DISPARAI/,
  );
  assert.equal(api.calls.length, 1);
});
test("preserva projeto com nome diferente mesmo que a referencia corresponda", async () => {
  const api = fakeApi([{ ...project, name: "CentrialHub" }]);
  await assert.rejects(
    provisionSupabase({
      apply: true,
      token: "unit-test-only",
      fetchImpl: api.fetchImpl,
    }),
    /nao e o DISPARAI/,
  );
  assert.equal(api.calls.length, 1);
});
test("interrompe quando ja existe estrutura, sem DDL", async () => {
  const api = fakeApi([project, [{ existing: "organizations" }]]);
  await assert.rejects(
    provisionSupabase({
      apply: true,
      token: "unit-test-only",
      fetchImpl: api.fetchImpl,
    }),
    /ja existe/,
  );
  assert.equal(api.calls.length, 2);
  assert.equal(api.calls[1].body.read_only, true);
});
test("401 administrativo nao imprime resposta do provedor nem tenta executar SQL", async () => {
  const api = fakeApi([
    { httpStatus: 401, body: { secret: "never-echo-provider-body" } },
  ]);
  await assert.rejects(
    provisionSupabase({
      apply: true,
      token: "unit-test-only",
      fetchImpl: api.fetchImpl,
    }),
    (error) =>
      /HTTP 401/.test(error.message) && !error.message.includes("never-echo"),
  );
  assert.equal(api.calls.length, 1);
});
test("resultado incerto nao e repetido automaticamente", async () => {
  const api = fakeApi([
    project,
    [{ existing: null }],
    new Error("network interruption"),
  ]);
  await assert.rejects(
    provisionSupabase({
      apply: true,
      token: "unit-test-only",
      fetchImpl: api.fetchImpl,
    }),
    /nao confirmado/,
  );
  assert.equal(api.calls.length, 3);
  assert.equal(api.calls.filter((c) => c.body?.read_only === false).length, 1);
});
test("sucesso exige validar as 30 tabelas e o RLS no destino fixo", async () => {
  const api = fakeApi([
    project,
    [{ existing: null }],
    [{ resultado: "ok" }],
    [{ tables: 30, protected: 30 }],
  ]);
  const result = await provisionSupabase({
    apply: true,
    token: "unit-test-only",
    fetchImpl: api.fetchImpl,
  });
  assert.equal(result.verified, true);
  assert.equal(api.calls.length, 4);
  assert.ok(
    api.calls.every((c) =>
      c.url.startsWith(`https://api.supabase.com/v1/projects/${PROJECT_REF}`),
    ),
  );
  assert.equal(api.calls[2].body.read_only, false);
  assert.ok(api.calls[2].body.query.includes("disparai_guard"));
  assert.equal(api.calls[3].body.read_only, true);
});
test("nao anuncia sucesso com RLS incompleto", async () => {
  const api = fakeApi([
    project,
    [{ existing: null }],
    [{ resultado: "ok" }],
    [{ tables: 30, protected: 29 }],
  ]);
  await assert.rejects(
    provisionSupabase({
      apply: true,
      token: "unit-test-only",
      fetchImpl: api.fetchImpl,
    }),
    /nao confirmou/,
  );
  assert.equal(api.calls.length, 4);
});

test("credencial administrativa privada tem precedencia e nunca usa chave VITE", () => {
  assert.equal(
    adminTokenFromEnvironment({
      DISPARAI_SUPABASE_ADMIN_TOKEN: "private-unit-test",
      SUPABASE_ACCESS_TOKEN: "legacy-unit-test",
    }),
    "private-unit-test",
  );
  assert.equal(
    adminTokenFromEnvironment({ SUPABASE_ACCESS_TOKEN: "legacy-unit-test" }),
    "legacy-unit-test",
  );
  assert.equal(
    adminTokenFromEnvironment({ VITE_SUPABASE_ANON_KEY: "public-unit-test" }),
    undefined,
  );
});

test("verificacao de banco existente usa somente leituras e nao envia parametros a API beta", async () => {
  const api = fakeApi([project, [{ tables: 30, protected: 30 }]]);
  const result = await provisionSupabase({
    verify: true,
    token: "unit-test-only",
    fetchImpl: api.fetchImpl,
  });
  assert.equal(result.mode, "verify");
  assert.equal(result.verified, true);
  assert.equal(api.calls.length, 2);
  assert.equal(api.calls[1].body.read_only, true);
  assert.equal(api.calls[1].body.parameters, undefined);
  assert.ok(api.calls[1].body.query.includes("'organizations'"));
});
