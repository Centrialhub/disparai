import { normalizePhone } from "./contacts";
import Papa from "papaparse";
const blank = (value: unknown) =>
  value === null || value === undefined || String(value).trim() === "";
const cell = (value: unknown) =>
  value instanceof Date
    ? value.toISOString().slice(0, 10)
    : String(value ?? "");
export function contactTable(input: unknown[][]) {
  const grid = input.filter((row) => row.some((value) => !blank(value)));
  if (!grid.length) throw new Error("Arquivo sem contatos.");
  if (grid[0].length === 1 && normalizePhone(cell(grid[0][0])))
    grid.unshift(["Telefone"]);
  else if (
    grid[0].length > 1 &&
    grid[0].some((value) => normalizePhone(cell(value)))
  )
    throw new Error(
      "Adicione cabeçalhos à primeira linha (ex.: Nome e Telefone) ou cole apenas uma coluna de telefones.",
    );
  const columns = grid[0].map((value) =>
    cell(value)
      .replace(/^\uFEFF/, "")
      .trim(),
  );
  if (
    !columns.length ||
    columns.some((c) => !c) ||
    new Set(columns.map((c) => c.toLocaleLowerCase("pt-BR"))).size !==
      columns.length
  )
    throw new Error(
      "As colunas precisam ter nomes únicos e preenchidos. Confira o cabeçalho da planilha.",
    );
  if (grid.length - 1 > 5000)
    throw new Error("Importe até 5.000 linhas por arquivo.");
  if (grid.length === 1)
    throw new Error(
      "Arquivo sem contatos. A primeira linha deve conter os títulos das colunas.",
    );
  const rows = grid.slice(1).map((row, index) => {
    if (row.slice(columns.length).some((value) => !blank(value)))
      throw new Error(
        `Linha ${index + 2}: há mais valores do que colunas. Confira os separadores e as aspas.`,
      );
    return Object.fromEntries(columns.map((name, i) => [name, cell(row[i])]));
  });
  return { columns, rows };
}
export function parseContactCsv(bytes: Uint8Array) {
  let text: string;
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    text = new TextDecoder("utf-16le").decode(bytes);
  else if (bytes[0] === 0xfe && bytes[1] === 0xff)
    text = new TextDecoder("utf-16be").decode(bytes);
  else {
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    } catch {
      text = new TextDecoder("windows-1252").decode(bytes);
    }
  }
  const result = Papa.parse<string[]>(text, { skipEmptyLines: "greedy" });
  const errors = result.errors.filter(
    (e) => e.code !== "UndetectableDelimiter",
  );
  if (errors.length)
    throw new Error(
      "CSV inválido. Confira as aspas e os separadores do arquivo.",
    );
  return contactTable(result.data);
}
export function importMapping(columns: string[]) {
  const name = columns.find((c) => /nome|name/i.test(c)) ?? "";
  const phone =
    columns.find((c) =>
      /telefone|phone|whats|celular|mobile|n[uú]mero|^tel$|^fone$/i.test(c),
    ) ??
    columns.find((c) => c !== name) ??
    "";
  const email = columns.find((c) => /e.?mail/i.test(c)) ?? "";
  return { name, phone, email };
}
