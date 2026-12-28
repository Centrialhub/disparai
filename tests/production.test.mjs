import test from "node:test";
import assert from "node:assert/strict";
import {
  configureProduction,
  PRODUCTION_ORIGIN,
} from "../scripts/configure-production.mjs";
import { PROJECT_REF } from "../scripts/provision-supabase.mjs";

test("produção: limita o destino e preserva configurações de segurança e chave de criptografia", async () => {
  const calls = [];
  const auth = {
    site_url: "http://localhost:3000",
    uri_allow_list: "http://localhost:3000/recuperar-senha",
    mailer_autoconfirm: false,
  };
  const fetchImpl = async (url, options) => {
    calls.push({ url, ...options });
    if (url.includes("/auth/v1/settings")) {
      assert.equal(options.headers.Authorization, undefined);
      return Response.json({});
    }
    assert.equal(options.headers.Authorization, "Bearer dummy-admin-token");
    if (url.endsWith(`/projects/${PROJECT_REF}`))
      return Response.json({
        ref: PROJECT_REF,
        name: "DISPARAI",
        status: "ACTIVE_HEALTHY",
      });
    if (url.endsWith("/config/auth")) {
      if (options.method === "PATCH")
        Object.assign(auth, JSON.parse(options.body));
      return Response.json(auth);
    }
    if (url.endsWith("/secrets")) {
      assert.deepEqual(
        JSON.parse(options.body).map((x) => x.name),
        ["ALLOWED_ORIGINS", "PUBLIC_BROWSER_KEY"],
      );
      return new Response(null, { status: 201 });
    }
    if (url.includes("/functions/deploy"))
      return Response.json({ slug: "public-config", status: "ACTIVE" });
    throw new Error("Unexpected request");
  };
  await configureProduction({
    apply: true,
    token: "dummy-admin-token",
    publicKey: "sb_publishable_unit_test",
    fetchImpl,
  });
  assert.equal(auth.site_url, PRODUCTION_ORIGIN);
  assert.equal(auth.mailer_autoconfirm, false);
  assert.ok(auth.uri_allow_list.includes("localhost:3000"));
  assert.ok(
    auth.uri_allow_list.includes(PRODUCTION_ORIGIN + "/recuperar-senha"),
  );
});
test("produção: recusa outro projeto e credenciais privadas no lugar da chave pública", async () => {
  await assert.rejects(
    configureProduction({
      apply: true,
      token: "test",
      publicKey: "sb_secret_forbidden",
    }),
  );
  const mutations = [];
  await assert.rejects(
    configureProduction({
      apply: true,
      token: "test",
      publicKey: "sb_publishable_test",
      fetchImpl: async (_url, options) => {
        if (options.method !== "GET") mutations.push(options);
        return Response.json({
          ref: PROJECT_REF,
          name: "CentrialHub",
          status: "ACTIVE_HEALTHY",
        });
      },
    }),
  );
  assert.equal(mutations.length, 0);
});
