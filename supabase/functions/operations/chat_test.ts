import {
  chatFileSpec,
  assertChatPath,
  chatMessagePayload,
  chatDownloadURL,
} from "../_shared/chat-media.ts";
function assert(v: unknown): asserts v {
  if (!v) throw new Error("Assertion failed");
}
function rejects(fn: () => unknown) {
  let bad = false;
  try {
    fn();
  } catch {
    bad = true;
  }
  assert(bad);
}
const org = "11111111-1111-4111-8111-111111111111",
  conv = "22222222-2222-4222-8222-222222222222",
  file = "33333333-3333-4333-8333-333333333333";
Deno.test(
  "chat: arquivos são validados por assinatura, extensão e limite real",
  () => {
    assert(
      chatFileSpec("foto.jpg", new Uint8Array([255, 216, 255, 0])).mime ===
        "image/jpeg",
    );
    assert(
      chatFileSpec("proposta.pdf", new TextEncoder().encode("%PDF-1.7"))
        .kind === "document",
    );
    assert(
      chatFileSpec("voz.mp3", new Uint8Array([255, 251, 0, 0])).kind ===
        "audio",
    );
    rejects(() =>
      chatFileSpec("imagem.png", new TextEncoder().encode("<html>")),
    );
    rejects(() => chatFileSpec("x.pdf", new Uint8Array(21 * 1024 * 1024)));
    rejects(() =>
      chatFileSpec("x.jpg", new Uint8Array(6 * 1024 * 1024).fill(255)),
    );
    rejects(() => chatFileSpec("x.svg", new TextEncoder().encode("<svg/>")));
  },
);
Deno.test("chat: caminho privado exige a mesma empresa e conversa", () => {
  const p = `${org}/conversations/${conv}/${file}.pdf`;
  assertChatPath(p, org, conv);
  rejects(() => assertChatPath(p, file, conv));
  rejects(() => assertChatPath(p, org, file));
  rejects(() => assertChatPath("https://example.com/a.pdf", org, conv));
  rejects(() =>
    assertChatPath(`${org}/conversations/${conv}/../a.pdf`, org, conv),
  );
});
Deno.test(
  "chat: texto, anexo, legenda e contexto usam os campos oficiais da Meta",
  () => {
    const text = chatMessagePayload(
      "+5511999999999",
      "text",
      "Olá 😊",
      undefined,
      undefined,
      "wamid.original",
    );
    assert(
      text.to === "5511999999999" &&
        text.type === "text" &&
        text.context?.message_id === "wamid.original",
    );
    const document = chatMessagePayload(
      "+5511999999999",
      "document",
      "Proposta",
      "123456",
      "proposta.pdf",
    ) as unknown as {
      document: { id: string; caption: string; filename: string };
    };
    assert(
      document.document.id === "123456" &&
        document.document.caption === "Proposta" &&
        document.document.filename === "proposta.pdf",
    );
    rejects(() =>
      chatMessagePayload("55", "audio", "Legenda não aceita", "123"),
    );
    rejects(() =>
      chatMessagePayload("55", "image", "", "https://example.com/x"),
    );
  },
);
Deno.test(
  "chat: download rejeita redirecionamento para origem arbitrária, HTTP e endereços internos",
  () => {
    assert(
      chatDownloadURL(
        "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=123",
      ).protocol === "https:",
    );
    for (const value of [
      "http://lookaside.fbsbx.com/x",
      "https://127.0.0.1/x",
      "https://lookaside.fbsbx.com.evil.test/x",
      "https://user:password@lookaside.fbsbx.com/x",
      "https://lookaside.fbsbx.com:8080/x",
    ])
      rejects(() => chatDownloadURL(value));
  },
);
