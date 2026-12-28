import test from "node:test";
import assert from "node:assert/strict";
import {
  configureEvolution,
  EVOLUTION_ORIGIN,
} from "../scripts/configure-evolution-connection.mjs";
import { PROJECT_REF } from "../scripts/provision-supabase.mjs";
test("Evolution setup: plano sem rede; configuração isolada, somente GET no servidor Evolution", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, ...init });
    if (url.startsWith(EVOLUTION_ORIGIN)) {
      assert.equal(init.method, "GET");
      assert.equal(init.headers, undefined);
      return Response.json({ version: "2.3.7" });
    }
    if (url.endsWith(PROJECT_REF))
      return Response.json({
        ref: PROJECT_REF,
        name: "DISPARAI",
        status: "ACTIVE_HEALTHY",
      });
    if (url.endsWith("/database/query"))
      return Response.json([{ decrypted_secret: "unit-admin-token" }]);
    if (url.endsWith("/secrets") && init.method === "GET")
      return Response.json([{ name: "INTEGRATION_ADMIN_SECRET" }]);
    if (url.endsWith("/secrets")) {
      assert.deepEqual(
        JSON.parse(init.body).map((s) => s.name),
        [
          "EVOLUTION_ALLOWED_ORIGIN",
          "EVOLUTION_EXPECTED_VERSION",
          "EVOLUTION_READ_ONLY",
          "INTEGRATION_ADMIN_SECRET",
        ],
      );
      return new Response(null, { status: 201 });
    }
    if (url.includes("/functions/deploy?slug="))
      return Response.json({ status: "ACTIVE", version: 1 });
    throw new Error("Unexpected request");
  };
  assert.equal((await configureEvolution({ fetchImpl })).mode, "plan");
  assert.equal(calls.length, 0);
  const result = await configureEvolution({
    apply: true,
    token: "unit-placeholder",
    fetchImpl,
  });
  assert.equal(result.liveVersion, "2.3.7");
  assert.equal(result.altersInstances, false);
  assert.equal(
    calls.filter((c) => c.url.startsWith(EVOLUTION_ORIGIN)).length,
    1,
  );
});
test("Evolution setup: servidor com versão diferente não altera configurações", async () => {
  let writes = 0;
  const fetchImpl = async (url, init) => {
    if (init.method !== "GET") writes++;
    return Response.json(
      url.startsWith(EVOLUTION_ORIGIN)
        ? { version: "2.4.0" }
        : { ref: PROJECT_REF, name: "DISPARAI", status: "ACTIVE_HEALTHY" },
    );
  };
  await assert.rejects(
    configureEvolution({ apply: true, token: "unit-placeholder", fetchImpl }),
  );
  assert.equal(writes, 0);
});
