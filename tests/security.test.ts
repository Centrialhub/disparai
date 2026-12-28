import { describe, it, expect } from "vitest";
import {
  trustedEvolutionOrigin,
  isPublicIp,
  graphBase,
  encryptSecret,
  decryptSecret,
} from "../supabase/functions/_shared/security";
describe("destinos permitidos e credenciais", () => {
  it.each([
    "https://evil.com",
    "http://api.example.com",
    "https://api.example.com@evil.com",
    "https://api.example.com/path",
    "https://api.example.com/?next=evil",
    "https://api.example.com:443/redirect",
    "https://127.0.0.1",
    "https://localhost",
    "https://api.example.com#x",
  ])("bloqueia destino não autorizado: %s", (url) =>
    expect(() =>
      trustedEvolutionOrigin(url, "https://api.example.com"),
    ).toThrow(),
  );
  it("exige configuração de backend e aceita origem exata", () => {
    expect(() =>
      trustedEvolutionOrigin("https://api.example.com", undefined),
    ).toThrow();
    expect(
      trustedEvolutionOrigin(
        "https://api.example.com/",
        "https://api.example.com",
      ),
    ).toBe("https://api.example.com");
  });
  it.each([
    "127.0.0.1",
    "10.1.1.1",
    "169.254.169.254",
    "172.16.0.1",
    "192.168.1.1",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::ffff:127.0.0.1",
    "fd00::1",
    "fe80::1",
    "2001:db8::1",
  ])("rejeita IP reservado: %s", (ip) => expect(isPublicIp(ip)).toBe(false));
  it("restringe o host e requer versão Graph explícita", () => {
    expect(() => graphBase(undefined)).toThrow();
    expect(() => graphBase("https://evil.com")).toThrow();
    expect(graphBase("v99.0")).toBe("https://graph.facebook.com/v99.0");
  });
  it("armazena ciphertext autenticado e detecta alteração", async () => {
    const key = btoa(
      String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))),
    );
    const secret = { token: "test-only-not-a-provider-credential" };
    const a = await encryptSecret(secret, key);
    const b = await encryptSecret(secret, key);
    expect(a.iv).not.toBe(b.iv);
    expect(JSON.stringify(a)).not.toContain(secret.token);
    expect(await decryptSecret(a, key)).toEqual(secret);
    await expect(
      decryptSecret({ ...a, ciphertext: b.ciphertext }, key),
    ).rejects.toThrow();
  });
});
