import { extractText } from "npm:unpdf@3.1.0";
import { extractDocx } from "../_shared/documents.ts";

Deno.test(
  "parser PDF extrai texto real em Deno sem serviços externos",
  async () => {
    const bytes = await Deno.readFile("tests/fixtures/conhecimento.pdf");
    const { text } = await extractText(bytes, { mergePages: true });
    if (!text.includes("Conhecimento confirmado de teste."))
      throw new Error("PDF não extraído");
  },
);
Deno.test(
  "parser DOCX extrai texto real sem executar HTML ou macros",
  async () => {
    const bytes = await Deno.readFile("tests/fixtures/conhecimento.docx");
    const value = extractDocx(bytes);
    if (!value.includes("Conhecimento confirmado de teste."))
      throw new Error("DOCX não extraído");
  },
);
