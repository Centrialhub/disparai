export type Component = {
  type: string;
  format?: string;
  text?: string;
  buttons?: { type: string; text: string; url?: string }[];
};
export function templatePayload(
  template: { name: string; language: string; components: Component[] },
  variables: Record<string, string>,
  to: string,
) {
  const components: unknown[] = [];
  for (const component of template.components) {
    if (component.type === "HEADER" && component.format === "IMAGE") {
      const id = variables.HEADER_MEDIA_ID;
      if (typeof id !== "string" || !/^\d{1,64}$/.test(id))
        throw new Error("Prepare a imagem de cabeçalho antes de enviar.");
      components.push({
        type: "header",
        parameters: [{ type: "image", image: { id } }],
      });
      continue;
    }
    if (
      component.type === "HEADER" &&
      component.format &&
      component.format !== "TEXT"
    )
      throw new Error(
        "Este template exige mídia. Configure o parâmetro de cabeçalho antes de enviar.",
      );
    if (component.type === "BODY" || component.type === "HEADER") {
      const keys = [
        ...new Set(
          [...String(component.text ?? "").matchAll(/\{\{(\d+)\}\}/g)].map(
            (m) => m[1],
          ),
        ),
      ].sort((a, b) => Number(a) - Number(b));
      if (keys.length)
        components.push({
          type: component.type.toLowerCase(),
          parameters: keys.map((k) => {
            const text =
              variables[`${component.type}_${k}`] ??
              (component.type === "BODY" ? variables[k] : undefined);
            if (!text?.trim() || text.length > 1024)
              throw new Error("Preencha todas as variáveis do template.");
            return { type: "text", text };
          }),
        });
    }
    if (component.type === "BUTTONS")
      component.buttons?.forEach((b, index) => {
        if (b.type === "QUICK_REPLY") {
          const payload =
            variables[`BUTTON_PAYLOAD_${index}`] ?? `${template.name}:${index}`;
          if (!payload.trim() || payload.length > 512)
            throw new Error("Payload de resposta rápida inválido.");
          components.push({
            type: "button",
            sub_type: "quick_reply",
            index: String(index),
            parameters: [{ type: "payload", payload }],
          });
        }
        if (b.type === "URL" && b.url?.includes("{{")) {
          const text = variables[`BUTTON_${index}`];
          if (!text?.trim()) throw new Error("Preencha a variável do botão.");
          components.push({
            type: "button",
            sub_type: "url",
            index: String(index),
            parameters: [{ type: "text", text }],
          });
        }
      });
  }
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: to.replace(/^\+/, ""),
    type: "template",
    template: {
      name: template.name,
      language: { code: template.language },
      ...(components.length ? { components } : {}),
    },
  };
}
export function textPayload(to: string, text: string) {
  if (!text.trim() || text.length > 4096) throw new Error("Texto inválido.");
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: to.replace(/^\+/, ""),
    type: "text",
    text: { body: text },
  };
}
export async function verifyMetaSignature(
  raw: string,
  signature: string | null,
  secret: string,
) {
  if (!signature?.match(/^sha256=[a-f0-9]{64}$/)) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  const bytes = Uint8Array.from(signature.slice(7).match(/../g)!, (h) =>
    parseInt(h, 16),
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    bytes,
    new TextEncoder().encode(raw),
  );
}
