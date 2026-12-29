import { describe, it, expect } from "vitest";
import {
  contactTable,
  parseContactCsv,
  importMapping,
} from "../src/lib/contact-import";
const csv = (text: string) => parseContactCsv(new TextEncoder().encode(text));
describe("leitura de planilhas de contatos", () => {
  it("lê CSV brasileiro com ponto e vírgula, BOM, espaços e campos entre aspas", () => {
    const result = csv(
      '\uFEFF Nome ; Celular ; cidade\r\n"Ana; Maria";11999999999;"São Paulo"\r\n',
    );
    expect(result.columns).toEqual(["Nome", "Celular", "cidade"]);
    expect(result.rows[0]["Nome"]).toBe("Ana; Maria");
    expect(importMapping(result.columns)).toMatchObject({
      name: "Nome",
      phone: "Celular",
    });
  });
  it("aceita CSV de uma única coluna de telefones", () => {
    const result = csv("telefone\n11999999999\n11888888888");
    expect(result.rows).toHaveLength(2);
    expect(importMapping(result.columns)).toMatchObject({
      name: "",
      phone: "telefone",
    });
  });
  it("lê acentos de CSV Windows-1252 sem substituir nomes", () => {
    const result = parseContactCsv(
      Uint8Array.from(
        [..."nome;Número\nJoão;11999999999"].map((c) => c.charCodeAt(0)),
      ),
    );
    expect(result.rows[0].nome).toBe("João");
    expect(importMapping(result.columns).phone).toBe("Número");
  });
  it("lê UTF-16 com BOM exportado de planilha", () => {
    const text = "nome\ttelefone\r\nAna\t11999999999",
      bytes = new Uint8Array(2 + text.length * 2);
    bytes.set([255, 254]);
    for (let i = 0; i < text.length; i++) {
      bytes[2 + i * 2] = text.charCodeAt(i) & 255;
      bytes[3 + i * 2] = text.charCodeAt(i) >> 8;
    }
    expect(parseContactCsv(bytes).rows[0].nome).toBe("Ana");
  });
  it.each([
    [
      ["Nome", "Nome"],
      ["Ana", "Bia"],
    ],
    [
      [" Nome ", "nome"],
      ["Ana", "Bia"],
    ],
    [
      ["nome", null],
      ["Ana", "123"],
    ],
  ])("rejeita títulos repetidos ou vazios sem perder colunas", (...args) => {
    // it.each treats each grid row as one argument; recover the grid explicitly.
    expect(() => contactTable(args as unknown[][])).toThrow(/nomes únicos/);
  });
  it("remove linhas vazias e preserva células opcionais de planilhas", () => {
    const result = contactTable([
      [null, null],
      ["Nome", "Telefone", "email"],
      ["Ana", 11999999999],
      [null, null],
    ]);
    expect(result.rows).toEqual([
      { Nome: "Ana", Telefone: "11999999999", email: "" },
    ]);
  });
  it("não aceita mais valores que títulos ou aspas quebradas", () => {
    expect(() => csv("nome,telefone\nAna,11999999999,extra")).toThrow(
      /mais valores/,
    );
    expect(() => csv('nome,telefone\n"Ana,11999999999')).toThrow(/aspas/);
  });
  it("informa arquivo vazio e limita a quantidade de registros", () => {
    expect(() => csv("nome,telefone\n")).toThrow(/sem contatos/);
    expect(() =>
      contactTable([
        ["nome", "telefone"],
        ...Array.from({ length: 5001 }, () => ["Ana", "11999999999"]),
      ]),
    ).toThrow(/5.000/);
  });
});

it("preserva o primeiro telefone quando a lista de uma coluna não tem cabeçalho", () => {
  const result = parseContactCsv(
    new TextEncoder().encode("11999999999\n11888888888"),
  );
  expect(result.columns).toEqual(["Telefone"]);
  expect(result.rows).toHaveLength(2);
  expect(result.rows[0].Telefone).toBe("11999999999");
});

it("não descarta silenciosamente a primeira linha de dados colados sem títulos", () => {
  expect(() =>
    parseContactCsv(
      new TextEncoder().encode("Ana\t11999999999\nBia\t11888888888"),
    ),
  ).toThrow(/cabeçalhos/);
});
