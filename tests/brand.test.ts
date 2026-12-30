import { describe, it, expect } from "vitest";
import { BRAND, brandedNotice, pageTitle } from "../src/lib/brand";
describe("identidade oficial", () => {
  it("usa nome, versão compacta e slogan oficiais em títulos", () => {
    expect(BRAND.name).toBe("Dispare360°");
    expect(BRAND.compactName).toBe("Di360°");
    expect(BRAND.slogan).toBe("Disparou. Respondeu. Vendeu.");
    expect(pageTitle("Conversas")).toBe("Conversas · Dispare360°");
  });
  it("atualiza somente a mensagem legada conhecida sem reescrever URLs, identificadores ou dados do cliente", () => {
    expect(
      brandedNotice(
        "Peça ao usuário para criar seu acesso no Disparai primeiro",
      ),
    ).toBe("Peça ao usuário para criar seu acesso no Dispare360° primeiro");
    for (const value of [
      "https://disparai-iota.vercel.app",
      "DISPARAI_META_ACCESS_TOKEN",
      "Meu contato usa DisparAI",
    ])
      expect(brandedNotice(value)).toBe(value);
  });
});
