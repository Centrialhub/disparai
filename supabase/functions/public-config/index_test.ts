import { handler } from "./index.ts";

function assert(value: unknown, message = "Assertion failed"): asserts value {
  if (!value) throw new Error(message);
}
for (const key of [
  undefined,
  "sb_secret_forbidden",
  "sb_publishable_test_placeholder",
]) {
  Deno.test(
    `config pública ${key === undefined ? "ausente" : key.startsWith("sb_secret_") ? "privada recusada" : "válida"}`,
    async () => {
      const previous = Deno.env.get("PUBLIC_BROWSER_KEY");
      try {
        if (key) Deno.env.set("PUBLIC_BROWSER_KEY", key);
        else Deno.env.delete("PUBLIC_BROWSER_KEY");
        const response = handler(new Request("https://example.com"));
        const body = await response.json();
        if (key?.startsWith("sb_publishable_")) {
          assert(response.status === 200);
          assert(Object.keys(body).sort().join(",") === "publishableKey,url");
          assert(body.publishableKey === key);
        } else {
          assert(response.status === 503);
          assert(response.headers.get("Cache-Control") === "no-store");
          assert(!JSON.stringify(body).includes("sb_secret_"));
        }
      } finally {
        if (previous) Deno.env.set("PUBLIC_BROWSER_KEY", previous);
        else Deno.env.delete("PUBLIC_BROWSER_KEY");
      }
    },
  );
}
Deno.test("config pública não aceita operações de escrita", () => {
  assert(
    handler(new Request("https://example.com", { method: "POST" })).status ===
      405,
  );
  assert(
    handler(new Request("https://example.com", { method: "OPTIONS" }))
      .status === 204,
  );
});
