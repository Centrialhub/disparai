import { describe, it, expect } from "vitest";
import {
  loadPublicConfig,
  parsePublicConfig,
  PROJECT_URL,
  PUBLIC_CONFIG_URL,
} from "../src/lib/public-config";

describe("configuração pública da publicação", () => {
  it("aceita somente a URL do projeto e uma chave publicável", () => {
    const value = {
      url: PROJECT_URL,
      publishableKey: "sb_publishable_unit_test_placeholder",
    };
    expect(parsePublicConfig(value)).toEqual({
      url: PROJECT_URL,
      key: value.publishableKey,
    });
    for (const invalid of [
      null,
      {},
      { ...value, url: "https://outro.supabase.co" },
      { ...value, publishableKey: "sb_secret_forbidden" },
      { ...value, publishableKey: "eyJ-forbidden" },
    ])
      expect(() => parsePublicConfig(invalid)).toThrow();
  });
  it("busca configuração sem cookies nem redirecionamentos e rejeita falhas", async () => {
    const fetcher: typeof fetch = async (url, options) => {
      expect(url).toBe(PUBLIC_CONFIG_URL);
      expect(options?.credentials).toBe("omit");
      expect(options?.redirect).toBe("error");
      return Response.json({
        url: PROJECT_URL,
        publishableKey: "sb_publishable_test",
      });
    };
    expect((await loadPublicConfig(fetcher)).url).toBe(PROJECT_URL);
    await expect(
      loadPublicConfig(async () => new Response(null, { status: 503 })),
    ).rejects.toThrow();
  });
});
