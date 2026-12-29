import type { Row } from "./data";
export type HistoricalTemplate = {
  name: string;
  campaignName: string;
  sections: { kind: "header" | "body" | "footer"; text: string }[];
  buttons: { text: string; url?: string }[];
  image: boolean;
  assetId: string;
  incomplete: boolean;
};
export function historicalTemplate(
  message: Row,
  templates: Row[],
  campaigns: Row[],
): HistoricalTemplate {
  const content = message.content as {
    template_id?: string;
    campaign_id?: string;
  };
  const campaign = campaigns.find((c) => c.id === content.campaign_id);
  const template = templates.find((t) => t.id === content.template_id);
  const variables = (campaign?.variables ?? {}) as Record<string, unknown>;
  const result: HistoricalTemplate = {
    name: String(template?.name ?? "Mensagem de campanha"),
    campaignName: String(campaign?.name ?? ""),
    sections: [],
    buttons: [],
    image: false,
    assetId:
      typeof variables.HEADER_MEDIA_ASSET === "string"
        ? variables.HEADER_MEDIA_ASSET
        : "",
    incomplete: !template,
  };
  function fill(text: string, kind: string) {
    return text.replace(/\{\{\s*(\d+)\s*\}\}/g, (_, key: string) => {
      const value =
        variables[`${kind}_${key}`] ??
        (kind === "BODY" ? variables[key] : undefined);
      if (typeof value !== "string" || !value.trim()) {
        result.incomplete = true;
        return "[valor não registrado]";
      }
      return value;
    });
  }
  const components = Array.isArray(template?.components)
    ? (template.components as {
        type: string;
        format?: string;
        text?: string;
        buttons?: { type: string; text: string; url?: string }[];
      }[])
    : [];
  for (const component of components) {
    const kind = String(component.type ?? "").toUpperCase();
    if (kind === "HEADER" && component.format === "IMAGE") {
      result.image = true;
      continue;
    }
    if (["HEADER", "BODY", "FOOTER"].includes(kind) && component.text)
      result.sections.push({
        kind: kind.toLowerCase() as "header" | "body" | "footer",
        text: fill(component.text, kind),
      });
    if (kind === "BUTTONS" && Array.isArray(component.buttons))
      component.buttons.forEach((button, index) => {
        let url = button.type === "URL" ? button.url : undefined;
        if (url?.includes("{{")) {
          const value = variables[`BUTTON_${index}`];
          if (typeof value === "string" && value.trim())
            url = url.replace(/\{\{\s*\d+\s*\}\}/g, () => value);
          else {
            url = undefined;
            result.incomplete = true;
          }
        }
        if (url && !/^https?:\/\//i.test(url)) url = undefined;
        result.buttons.push({ text: button.text, ...(url ? { url } : {}) });
      });
  }
  if (!result.sections.length) result.incomplete = true;
  return result;
}
export function conversationHasReply(conversation: Row) {
  return (
    typeof conversation.last_customer_message_at === "string" &&
    Number.isFinite(Date.parse(conversation.last_customer_message_at))
  );
}
