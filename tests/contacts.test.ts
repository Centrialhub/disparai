import { describe, it, expect } from "vitest";
import { inspectImport, normalizePhone } from "../src/lib/contacts";
describe("normalização e revisão de importação", () => {
  it.each([
    ["(11) 99999-9999", "+5511999999999"],
    ["+1 (202) 555-0123", "+12025550123"],
    ["0055 11 99999-9999", "+5511999999999"],
    ["abc", null],
    ["123", null],
    ["+000000000", null],
    ["12345678901234567", null],
  ])("normaliza %s", (input, expected) =>
    expect(normalizePhone(input)).toBe(expected),
  );
  it("identifica duplicados no arquivo e na base, sem presumir consentimento", () => {
    const result = inspectImport(
      [
        { nome: "Ana", tel: "11999999999" },
        { nome: "Ana repetida", tel: "+55 11 99999-9999" },
        { nome: "Bia", tel: "11888888888" },
        { nome: "", tel: "11777777777" },
        { nome: "Inválido", tel: "abc" },
      ],
      "nome",
      "tel",
      ["+5511888888888"],
    );
    expect(result.filter((r) => r.valid)).toHaveLength(1);
    expect(result.filter((r) => r.duplicate)).toHaveLength(2);
    expect(result.filter((r) => !r.valid && !r.duplicate)).toHaveLength(2);
    expect(result[0]).not.toHaveProperty("consent");
  });
});

it("uma linha inválida não elimina um contato válido posterior com o mesmo telefone", () => {
  const rows = inspectImport(
    [
      { nome: "", tel: "11999999999" },
      { nome: "Ana", tel: "11999999999" },
    ],
    "nome",
    "tel",
  );
  expect(rows[0].valid).toBe(false);
  expect(rows[1].valid).toBe(true);
  expect(rows[1].duplicate).toBe(false);
});
it("uma lista sem coluna de nome pode usar o próprio telefone como identificação", () => {
  const [row] = inspectImport([{ telefone: "11999999999" }], "", "telefone");
  expect(row.valid).toBe(true);
  expect(row.name).toBe("+5511999999999");
});
it("nomes muito longos ficam inválidos antes de tentar gravar", () => {
  expect(
    inspectImport(
      [{ nome: "a".repeat(201), tel: "11999999999" }],
      "nome",
      "tel",
    )[0],
  ).toMatchObject({ valid: false, reason: "Nome com mais de 200 caracteres" });
});
