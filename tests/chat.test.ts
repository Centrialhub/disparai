import { describe, expect, it } from "vitest";
import { attachmentKind, chatText, chatTime } from "../src/lib/chat";
import type { Row } from "../src/lib/data";
const message = (type: string, content: Record<string, unknown>): Row => ({
  id: "message",
  organization_id: "org",
  created_at: "2026-01-01",
  type,
  content,
});
describe("mensagens do chat", () => {
  it("interpreta texto humano, texto recebido e resposta de botão da Meta", () => {
    expect(chatText(message("text", { text: "Olá 😊" }))).toBe("Olá 😊");
    expect(chatText(message("text", { text: { body: "Recebida" } }))).toBe(
      "Recebida",
    );
    expect(
      chatText(
        message("interactive", {
          interactive: { button_reply: { title: "Quero saber mais" } },
        }),
      ),
    ).toBe("Quero saber mais");
    expect(chatText(message("button", { button: { text: "Sim" } }))).toBe(
      "Sim",
    );
  });
  it("identifica legenda de mídia e documento sem expor identificadores internos", () => {
    expect(
      chatText(message("image", { image: { caption: "Meu imóvel" } })),
    ).toBe("Meu imóvel");
    expect(
      chatText(
        message("document", {
          chat_media: { filename: "proposta.pdf", asset_id: "private-id" },
        }),
      ),
    ).toBe("proposta.pdf");
    expect(chatText(message("audio", { audio: { id: "private-id" } }))).toBe(
      "Áudio",
    );
  });
  it("mostra cartões de contato e somente coordenadas válidas", () => {
    expect(
      chatText(
        message("contacts", {
          contacts: [
            {
              name: { formatted_name: "Ana" },
              phones: [{ phone: "+5511999999999" }],
            },
          ],
        }),
      ),
    ).toBe("Ana +5511999999999");
    expect(
      chatText(
        message("location", {
          location: { latitude: -15, longitude: -45, name: "Escritório" },
        }),
      ),
    ).toContain("https://www.google.com/maps?q=-15,-45");
    expect(
      chatText(
        message("location", { location: { latitude: 900, longitude: 900 } }),
      ),
    ).toBe("Mensagem");
    expect(chatTime("invalid date")).toBe("");
  });
});
describe("seleção de anexos", () => {
  it("classifica formatos aceitos antes do upload sem depender de MIME fornecido pelo navegador", () => {
    for (const [name, kind] of [
      ["FOTO.JPG", "image"],
      ["arquivo.pdf", "document"],
      ["voz.mp3", "audio"],
      ["voz.ogg", "audio"],
      ["filme.mp4", "video"],
      ["dados.xlsx", "document"],
    ])
      expect(attachmentKind(new File(["bytes"], name))).toBe(kind);
  });
  it("recusa vazio, HTML e extensões executáveis", () => {
    for (const file of [
      new File([], "foto.png"),
      new File(["html"], "index.html"),
      new File(["exe"], "documento.pdf.exe"),
    ])
      expect(() => attachmentKind(file)).toThrow();
  });
  it("aplica os limites específicos de imagem, documento, áudio e vídeo", () => {
    for (const [name, size] of [
      ["foto.jpg", 6],
      ["arquivo.pdf", 21],
      ["voz.mp3", 17],
      ["video.mp4", 17],
    ] as const)
      expect(() =>
        attachmentKind(new File([new Uint8Array(size * 1024 * 1024)], name)),
      ).toThrow(/MB/);
  });
});
