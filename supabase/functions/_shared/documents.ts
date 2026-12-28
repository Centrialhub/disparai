import { unzipSync } from "npm:fflate@0.8.4";
import { XMLParser } from "npm:fast-xml-parser@5.12.2";
export function extractDocx(bytes: Uint8Array): string {
  if (bytes.length > 5 * 1024 * 1024) throw new Error("Documento muito grande");
  const files = unzipSync(bytes, {
    filter: (file) =>
      file.name === "word/document.xml" && file.originalSize <= 2_000_000,
  });
  const document = files["word/document.xml"];
  if (!document || document.length > 2_000_000)
    throw new Error("DOCX inválido ou texto excessivo");
  const xml = new TextDecoder("utf-8", { fatal: true }).decode(document);
  if (/<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error("Declarações externas não permitidas");
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: true,
    ignoreDeclaration: true,
    trimValues: false,
    processEntities: false,
  });
  const output: string[] = [];
  function visit(value: unknown, inText = false) {
    if (Array.isArray(value)) {
      value.forEach((v) => visit(v, inText));
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [tag, child] of Object.entries(value)) {
      if (tag === "#text" && inText) output.push(String(child));
      else {
        const name = tag.split(":").pop();
        visit(child, inText || name === "t");
        if (name === "p") output.push("\n");
      }
    }
  }
  visit(parser.parse(xml));
  return output
    .join("")
    .replace(/&(?:amp|lt|gt|quot|apos|#\d+|#x[a-f0-9]+);/gi, (entity) => {
      const name = entity.slice(1, -1);
      const standard: Record<string, string> = {
        amp: "&",
        lt: "<",
        gt: ">",
        quot: '"',
        apos: "'",
      };
      if (standard[name]) return standard[name];
      const point = name.startsWith("#x")
        ? parseInt(name.slice(2), 16)
        : parseInt(name.slice(1), 10);
      return point > 0 &&
        point <= 0x10ffff &&
        !(point >= 0xd800 && point <= 0xdfff)
        ? String.fromCodePoint(point)
        : "�";
    });
}
