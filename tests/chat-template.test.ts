import { describe, expect, it } from "vitest";
import {
  historicalTemplate,
  conversationHasReply,
} from "../src/lib/chat-template";
import type { Row } from "../src/lib/data";
const row = (extra: Record<string, unknown>): Row => ({
  id: "message",
  organization_id: "org",
  created_at: "2026-01-01",
  ...extra,
});
const message = row({
  type: "template",
  content: { template_id: "template", campaign_id: "campaign" },
});
describe("histórico de campanhas no chat", () => {
  it("recupera cabeçalho, texto personalizado, rodapé, imagem privada e botões da campanha", () => {
    const result = historicalTemplate(
      message,
      [
        row({
          id: "template",
          name: "oferta",
          components: [
            { type: "HEADER", format: "IMAGE" },
            { type: "BODY", text: "Olá {{1}}, conheça {{2}}." },
            { type: "FOOTER", text: "Cazza Imóveis" },
            {
              type: "BUTTONS",
              buttons: [
                {
                  type: "URL",
                  text: "Ver imóvel",
                  url: "https://example.com/{{1}}",
                },
                { type: "QUICK_REPLY", text: "Tenho interesse" },
              ],
            },
          ],
        }),
      ],
      [
        row({
          id: "campaign",
          name: "Oferta zona sul",
          variables: {
            BODY_1: "Ana",
            "2": "o lote",
            HEADER_MEDIA_ASSET: "asset",
            BUTTON_0: "lote-1",
          },
        }),
      ],
    );
    expect(result.sections.map((s) => s.text)).toEqual([
      "Olá Ana, conheça o lote.",
      "Cazza Imóveis",
    ]);
    expect(result.buttons).toEqual([
      { text: "Ver imóvel", url: "https://example.com/lote-1" },
      { text: "Tenho interesse" },
    ]);
    expect(result.assetId).toBe("asset");
    expect(result.image).toBe(true);
    expect(result.incomplete).toBe(false);
  });
  it("não inventa valores ausentes nem reaproveita variável de corpo no cabeçalho", () => {
    const result = historicalTemplate(
      message,
      [
        row({
          id: "template",
          components: [
            { type: "HEADER", text: "{{1}}" },
            { type: "BODY", text: "{{1}}" },
          ],
        }),
      ],
      [row({ id: "campaign", variables: { "1": "Ana" } })],
    );
    expect(result.sections.map((s) => s.text)).toEqual([
      "[valor não registrado]",
      "Ana",
    ]);
    expect(result.incomplete).toBe(true);
    expect(historicalTemplate(message, [], []).incomplete).toBe(true);
  });
  it("trata valores com cifrão como texto e não executa links com protocolo inseguro", () => {
    const result = historicalTemplate(
      message,
      [
        row({
          id: "template",
          components: [
            { type: "BODY", text: "Valor {{1}}" },
            {
              type: "BUTTONS",
              buttons: [
                { type: "URL", text: "Inseguro", url: "javascript:alert(1)" },
                {
                  type: "URL",
                  text: "Visitar",
                  url: "https://example.com/{{1}}",
                },
              ],
            },
          ],
        }),
      ],
      [
        row({
          id: "campaign",
          variables: { BODY_1: "$& <script>", BUTTON_1: "$&" },
        }),
      ],
    );
    expect(result.sections[0].text).toBe("Valor $& <script>");
    expect(result.buttons[0].url).toBeUndefined();
    expect(result.buttons[1].url).toBe("https://example.com/$&");
  });
  it("separa resposta recebida de disparos, leitura e entrega sem resposta", () => {
    expect(
      conversationHasReply(
        row({ last_customer_message_at: null, unread_count: 0 }),
      ),
    ).toBe(false);
    expect(
      conversationHasReply(row({ last_customer_message_at: "not-a-date" })),
    ).toBe(false);
    expect(
      conversationHasReply(
        row({
          last_customer_message_at: "2026-01-01T12:00:00Z",
          unread_count: 0,
        }),
      ),
    ).toBe(true);
  });
});
