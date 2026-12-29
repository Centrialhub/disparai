import type { Row } from "./data";
import { supabase } from "./supabase";
import { operations } from "./operations";
export const CHAT_ACCEPT =
  ".jpg,.jpeg,.png,.pdf,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.mp3,.m4a,.ogg,.mp4,.3gp";
export type ChatAttachment = {
  file: File;
  kind: "image" | "audio" | "video" | "document";
  url: string;
  assetId?: string;
};
export function attachmentKind(file: File): ChatAttachment["kind"] {
  const ext = file.name.toLowerCase().split(".").pop() ?? "";
  const kind = ["jpg", "jpeg", "png"].includes(ext)
    ? "image"
    : ["mp3", "m4a", "ogg"].includes(ext)
      ? "audio"
      : ["mp4", "3gp"].includes(ext)
        ? "video"
        : "document";
  if (!CHAT_ACCEPT.split(",").includes("." + ext))
    throw new Error(
      "Use JPG, PNG, PDF, Office, TXT, MP3, OGG/Opus, M4A ou MP4.",
    );
  const max = kind === "image" ? 5 : kind === "document" ? 20 : 16;
  if (!file.size || file.size > max * 1024 * 1024)
    throw new Error(`Este arquivo deve ter até ${max} MB.`);
  return kind;
}
export function chatText(m: Row): string {
  const c = m.content as Record<string, unknown>;
  const text = c.text as string | { body?: string } | undefined;
  if (typeof text === "string" && text) return text;
  if (typeof text === "object" && text?.body) return text.body;
  const interactive = c.interactive as
    | { button_reply?: { title?: string }; list_reply?: { title?: string } }
    | undefined;
  const button = c.button as { text?: string } | undefined;
  if (
    interactive?.button_reply?.title ||
    interactive?.list_reply?.title ||
    button?.text
  )
    return (
      interactive?.button_reply?.title ??
      interactive?.list_reply?.title ??
      button?.text ??
      ""
    );
  if (m.type === "location") {
    const loc = c.location as
      | {
          name?: string;
          address?: string;
          latitude?: number;
          longitude?: number;
        }
      | undefined;
    if (
      loc &&
      typeof loc.latitude === "number" &&
      typeof loc.longitude === "number" &&
      Math.abs(loc.latitude) <= 90 &&
      Math.abs(loc.longitude) <= 180
    )
      return `${loc.name ?? "Localização"}${loc.address ? " · " + loc.address : ""}\nhttps://www.google.com/maps?q=${loc.latitude},${loc.longitude}`;
  }
  if (m.type === "contacts" && Array.isArray(c.contacts))
    return c.contacts
      .map(
        (p: {
          name?: { formatted_name?: string };
          phones?: { phone?: string }[];
        }) =>
          `${p.name?.formatted_name ?? "Contato"} ${p.phones?.map((n) => n.phone ?? "").join(" · ") ?? ""}`,
      )
      .join("\n");
  const media = (c.chat_media ?? c[String(m.type)]) as
    { caption?: string; filename?: string } | undefined;
  return (
    media?.caption ??
    media?.filename ??
    {
      image: "Imagem",
      audio: "Áudio",
      video: "Vídeo",
      document: "Documento",
      sticker: "Figurinha",
      template: "Template oficial enviado",
      reaction: "Reação",
    }[String(m.type)] ??
    "Mensagem"
  );
}
export const chatStatus: Record<string, string> = {
  pending: "Na fila",
  sent: "Enviada",
  delivered: "Entregue",
  read: "Lida",
  received: "Recebida",
  failed: "Falhou",
  cancelled: "Cancelada",
  uncertain: "Confirmação pendente",
};
export function chatTime(value: unknown) {
  const d = new Date(String(value));
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
export async function uploadChatAttachment(
  org: string,
  conversation: string,
  file: File,
) {
  if (!supabase) throw new Error("Entre na sua conta.");
  attachmentKind(file);
  const ext = file.name.toLowerCase().split(".").pop();
  const path = `${org}/conversations/${conversation}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage
    .from("chat-media")
    .upload(path, file, {
      upsert: false,
      contentType: file.type || "application/octet-stream",
    });
  if (error)
    throw new Error(
      "Não foi possível enviar o arquivo privado. Confira sua conexão.",
    );
  try {
    return await operations("chat.media.prepare", {
      organization_id: org,
      conversation_id: conversation,
      storage_path: path,
      filename: file.name.slice(-180),
    });
  } catch (e) {
    void supabase.storage.from("chat-media").remove([path]);
    throw e;
  }
}
export async function fetchChatMedia(org: string, message: string) {
  if (!supabase) throw new Error("Entre na sua conta.");
  const result = await supabase.functions.invoke("operations", {
    body: {
      action: "chat.media.read",
      organization_id: org,
      message_id: message,
    },
  });
  if (result.error)
    throw new Error(
      "Não foi possível carregar esta mídia. Ela pode ter expirado na Meta.",
    );
  if (!(result.data instanceof Blob))
    throw new Error("Resposta de mídia indisponível.");
  return URL.createObjectURL(
    new Blob([result.data], {
      type:
        result.response?.headers.get("X-Media-Type") ??
        "application/octet-stream",
    }),
  );
}
