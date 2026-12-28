import test from "node:test";
import assert from "node:assert/strict";
import {
  provisionIntegration,
  integrationFromEnvironment,
} from "../scripts/provision-integrations.mjs";
import { PROJECT_REF } from "../scripts/provision-supabase.mjs";
const org = "11111111-1111-4111-8111-111111111111";
test("provisiona somente por backend, guarda escopo e nunca encaminha PAT como chave do endpoint", async () => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, ...init });
    if (url.endsWith(PROJECT_REF))
      return Response.json({
        ref: PROJECT_REF,
        name: "DISPARAI",
        status: "ACTIVE_HEALTHY",
      });
    if (url.endsWith("/database/query"))
      return Response.json([
        { decrypted_secret: "unit-integration-admin-token" },
      ]);
    assert.equal(
      url,
      `https://${PROJECT_REF}.supabase.co/functions/v1/integration-admin`,
    );
    assert.equal(
      init.headers.Authorization,
      "Bearer unit-integration-admin-token",
    );
    assert.equal(init.headers.origin, undefined);
    const body = JSON.parse(init.body);
    assert.equal(body.organization_id, org);
    assert.equal(body.integration.config.api_key, "unit-provider-placeholder");
    return Response.json({ stored: true, validated: false });
  };
  const args = {
    org,
    provider: "openai",
    token: "unit-management-placeholder",
    environment: { DISPARAI_OPENAI_API_KEY: "unit-provider-placeholder" },
    fetchImpl,
  };
  assert.equal((await provisionIntegration(args)).mode, "plan");
  assert.equal(calls.length, 0);
  const result = await provisionIntegration({ ...args, apply: true });
  assert(result.stored);
  assert(!result.validated);
  assert.equal(result.sends, 0);
  assert(!JSON.stringify(result).includes("placeholder"));
});
test("provisionamento exige empresa, valores privados e projeto correto", async () => {
  assert.throws(() => integrationFromEnvironment("openai", {}));
  await assert.rejects(provisionIntegration({ provider: "openai" }));
  let calls = 0;
  await assert.rejects(
    provisionIntegration({
      apply: true,
      org,
      provider: "openai",
      token: "unit",
      environment: { DISPARAI_OPENAI_API_KEY: "unit-placeholder" },
      fetchImpl: async () => {
        calls++;
        return Response.json({
          ref: PROJECT_REF,
          name: "CentrialHub",
          status: "ACTIVE_HEALTHY",
        });
      },
    }),
  );
  assert.equal(calls, 1);
});
