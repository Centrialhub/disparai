import test from "node:test";
import assert from "node:assert/strict";
import { deployChat } from "../scripts/deploy-chat.mjs";
import { PROJECT_REF } from "../scripts/provision-supabase.mjs";
const token = "unit-test-admin-placeholder";
function api({
  invalid = false,
  otherProject = false,
  installed = false,
  badHealth = false,
  readOnly = false,
} = {}) {
  const calls = [];
  let healthCalls = 0;
  async function fetchImpl(url, options) {
    calls.push({ url, ...options });
    if (invalid)
      return Response.json(
        { message: "Do not print credentials" },
        { status: 401 },
      );
    if (url.endsWith(`/projects/${PROJECT_REF}`))
      return Response.json({
        ref: PROJECT_REF,
        name: otherProject ? "CentrialHub" : "disparai",
        status: "ACTIVE_HEALTHY",
      });
    if (url.endsWith("/database/query")) {
      const { query } = JSON.parse(options.body);
      if (query.startsWith("select version"))
        return Response.json([
          { version: "202612280023" },
          ...(installed
            ? [{ version: "202612280024" }, { version: "202612280025" }]
            : []),
        ]);
      if (query.startsWith("select current_user"))
        return Response.json([
          { can_create: !readOnly, can_insert: !readOnly },
        ]);
      if (query.startsWith("select decrypted_secret"))
        return Response.json([
          { decrypted_secret: "unit-test-worker-placeholder" },
        ]);
      if (query.startsWith("select c.relrowsecurity"))
        return Response.json([
          { rls: true, private_bucket: true, queue_rpc: true },
        ]);
      return Response.json([]);
    }
    if (url.includes(".supabase.co/functions/v1/worker")) {
      assert.deepEqual(JSON.parse(options.body), { mode: "health" });
      return Response.json({
        outbound_enabled: false,
        human_replies_enabled: true,
        campaigns_enabled: true,
        chat_media_version: ++healthCalls > 1 ? (badHealth ? 0 : 1) : 0,
      });
    }
    if (url.includes("/functions/deploy?slug="))
      return Response.json({ status: "ACTIVE", version: 12 });
    throw new Error("Unexpected request");
  }
  return { fetchImpl, calls };
}
test("chat: plano não faz rede nem requer credenciais", async () => {
  const result = await deployChat({
    fetchImpl: () => {
      throw new Error("No network");
    },
  });
  assert.equal(result.sendsMessages, false);
  assert.equal(result.changesDispatchFlags, false);
});
test("chat: 401 e outro projeto interrompem antes de alterações sem expor resposta", async () => {
  for (const config of [{ invalid: true }, { otherProject: true }]) {
    const fake = api(config);
    await assert.rejects(
      () => deployChat({ apply: true, token, ...fake }),
      /HTTP 401|Destino não autorizado/,
    );
    assert.equal(fake.calls.length, 1);
  }
});
test("chat: aplica somente sua migration e publica worker antes de operations sem alterar flags, cron, instâncias ou mensagens", async () => {
  const fake = api();
  const result = await deployChat({ apply: true, token, ...fake });
  assert.equal(result.messagesSent, 0);
  assert.equal(result.dispatchFlagsPreserved, true);
  assert.equal(
    fake.calls
      .filter((c) => c.url.includes("/functions/deploy"))
      .map((c) => c.url.split("=").pop())
      .join(","),
    "worker,operations",
  );
  assert.equal(
    fake.calls.filter(
      (c) =>
        c.url.endsWith("/database/query") &&
        JSON.parse(c.body).query.startsWith("begin;"),
    ).length,
    1,
  );
  assert.equal(
    fake.calls.some((c) => /\/secrets|\/instance|\/messages|cron/.test(c.url)),
    false,
  );
  assert.equal(JSON.stringify(result).includes("placeholder"), false);
});
test("chat: não repete DDL já aplicado e não ativa operations se worker não suportar a versão", async () => {
  const fake = api({ installed: true, badHealth: true });
  await assert.rejects(
    () => deployChat({ apply: true, token, ...fake }),
    /Ativação interrompida/,
  );
  assert.equal(
    fake.calls.some(
      (c) =>
        c.url.endsWith("/database/query") &&
        JSON.parse(c.body).query.startsWith("begin;"),
    ),
    false,
  );
  assert.equal(
    fake.calls.some((c) => c.url.endsWith("slug=operations")),
    false,
  );
});

test("chat: token válido somente leitura é identificado antes de Vault, DDL e publicação", async () => {
  const fake = api({ readOnly: true });
  await assert.rejects(
    () => deployChat({ apply: true, token, ...fake }),
    /só tem leitura no banco/,
  );
  assert.equal(
    fake.calls.some(
      (c) => c.url.includes("/functions/") || c.url.endsWith("/secrets"),
    ),
    false,
  );
  assert.equal(
    fake.calls.some(
      (c) =>
        c.url.endsWith("/database/query") &&
        JSON.parse(c.body).query.includes("decrypted_secret"),
    ),
    false,
  );
  assert.equal(
    fake.calls
      .filter((c) => c.url.endsWith("/database/query"))
      .every((c) => JSON.parse(c.body).query.startsWith("select")),
    true,
  );
});
