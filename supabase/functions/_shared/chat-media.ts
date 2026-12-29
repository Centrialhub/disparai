import { credentials, graphVersion, SafeError, type DB } from "./runtime.ts";
import { graphBase } from "./security.ts";
import { textPayload } from "./messaging.ts";
export const CHAT_FILE_MAX = 20 * 1024 * 1024;
export function chatFileSpec(filename: string, bytes: Uint8Array) {
  const ext = filename.toLowerCase().split(".").pop();
  let kind = "document",
    mime = "";
  const starts = (s: number[]) => s.every((v, i) => bytes[i] === v);
  if (!bytes.length || bytes.length > CHAT_FILE_MAX)
    throw new SafeError("O arquivo deve ter até 20 MB.");
  if (["jpg", "jpeg"].includes(ext ?? "") && starts([255, 216, 255])) {
    kind = "image";
    mime = "image/jpeg";
  } else if (ext === "png" && starts([137, 80, 78, 71, 13, 10, 26, 10])) {
    kind = "image";
    mime = "image/png";
  } else if (ext === "pdf" && starts([37, 80, 68, 70, 45]))
    mime = "application/pdf";
  else if (
    ext === "mp3" &&
    (starts([73, 68, 51]) || (bytes[0] === 255 && (bytes[1] & 224) === 224))
  ) {
    kind = "audio";
    mime = "audio/mpeg";
  } else if (
    ["mp4", "m4a", "3gp"].includes(ext ?? "") &&
    new TextDecoder().decode(bytes.slice(4, 8)) === "ftyp"
  ) {
    kind = ext === "m4a" ? "audio" : "video";
    mime =
      ext === "3gp" ? "video/3gpp" : ext === "m4a" ? "audio/mp4" : "video/mp4";
  } else if (
    ext === "ogg" &&
    new TextDecoder().decode(bytes.slice(0, 4)) === "OggS" &&
    new TextDecoder().decode(bytes.slice(0, 120)).includes("OpusHead")
  ) {
    kind = "audio";
    mime = "audio/ogg";
  } else if (
    ["txt", "csv"].includes(ext ?? "") &&
    !bytes.slice(0, 8192).includes(0)
  ) {
    mime = "text/plain";
  } else if (
    ["docx", "xlsx", "pptx"].includes(ext ?? "") &&
    starts([80, 75, 3, 4])
  )
    mime =
      ext === "docx"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : ext === "xlsx"
          ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  else if (
    ["doc", "xls", "ppt"].includes(ext ?? "") &&
    starts([208, 207, 17, 224, 161, 177, 26, 225])
  )
    mime =
      ext === "doc"
        ? "application/msword"
        : ext === "xls"
          ? "application/vnd.ms-excel"
          : "application/vnd.ms-powerpoint";
  if (!mime)
    throw new SafeError(
      "Formato não aceito. Use JPG, PNG, PDF, TXT, Office, MP3, OGG/Opus, M4A ou MP4.",
    );
  if (
    (kind === "image" && bytes.length > 5 * 1024 * 1024) ||
    (["video", "audio"].includes(kind) && bytes.length > 16 * 1024 * 1024)
  )
    throw new SafeError(
      kind === "image"
        ? "Imagens devem ter até 5 MB."
        : "Áudio e vídeo devem ter até 16 MB.",
    );
  return { kind, mime };
}
export function chatFilename(value: string) {
  return value.replace(/[\x00-\x1f\x7f\\/]/g, "_").slice(-180) || "arquivo";
}
export function assertChatPath(
  path: string,
  org: string,
  conversation: string,
) {
  if (
    !/^[a-f0-9-]{36}\/conversations\/[a-f0-9-]{36}\/[a-f0-9-]{36}\.[a-z0-9]{1,6}$/.test(
      path,
    ) ||
    path.split("/")[0] !== org ||
    path.split("/")[2] !== conversation
  )
    throw new SafeError("O anexo deve pertencer a esta conversa.", 403);
}
async function chatConversation(db: DB, org: string, conversation: string) {
  const { data, error } = await db
    .from("conversations")
    .select("id,connection_id")
    .eq("organization_id", org)
    .eq("id", conversation)
    .single();
  if (error || !data)
    throw new SafeError("Conversa não encontrada nesta empresa.", 404);
  return data;
}
async function chatHash(bytes: Uint8Array) {
  return Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer),
    ),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function prepareChatMedia(
  db: DB,
  org: string,
  conversation: string,
  path: string,
  filename: string,
  actor: string,
) {
  assertChatPath(path, org, conversation);
  await chatConversation(db, org, conversation);
  const { data: file, error } = await db.storage
    .from("chat-media")
    .download(path);
  if (error || !file)
    throw new SafeError("Não foi possível ler o arquivo privado.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const name = chatFilename(filename);
  const spec = chatFileSpec(name, bytes);
  const hash = await chatHash(bytes);
  const { data: existing } = await db
    .from("chat_media_assets")
    .select("id,sha256,filename")
    .eq("organization_id", org)
    .eq("storage_path", path)
    .maybeSingle();
  if (existing) {
    if (existing.sha256 !== hash || existing.filename !== name)
      throw new SafeError("O anexo mudou. Selecione o arquivo novamente.");
    return {
      id: existing.id,
      kind: spec.kind,
      mime_type: spec.mime,
      filename: name,
      file_size: bytes.length,
    };
  }
  const { data, error: insertError } = await db
    .from("chat_media_assets")
    .insert({
      organization_id: org,
      conversation_id: conversation,
      storage_path: path,
      filename: name,
      mime_type: spec.mime,
      kind: spec.kind,
      file_size: bytes.length,
      sha256: hash,
      created_by: actor,
    })
    .select("id")
    .single();
  if (insertError) throw new SafeError("Não foi possível registrar o arquivo.");
  return {
    id: data.id,
    kind: spec.kind,
    mime_type: spec.mime,
    filename: name,
    file_size: bytes.length,
  };
}
export function chatMessagePayload(
  to: string,
  kind: string,
  text: string,
  mediaId?: string,
  filename?: string,
  context?: string,
) {
  const common = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: to.replace(/^\+/, ""),
    ...(context ? { context: { message_id: context } } : {}),
  };
  if (kind === "text")
    return {
      ...textPayload(to, text),
      ...(context ? { context: { message_id: context } } : {}),
    };
  if (
    !["image", "audio", "video", "document"].includes(kind) ||
    !mediaId ||
    !/^\d{1,64}$/.test(mediaId)
  )
    throw new SafeError("Anexo inválido.");
  if (text.length > 1024 || (kind === "audio" && text))
    throw new SafeError("Legenda inválida.");
  return {
    ...common,
    type: kind,
    [kind]: {
      id: mediaId,
      ...(text && kind !== "audio" ? { caption: text } : {}),
      ...(kind === "document"
        ? { filename: chatFilename(filename ?? "arquivo") }
        : {}),
    },
  };
}
export async function chatOutgoingPayload(
  db: DB,
  org: string,
  connection: string,
  phoneId: string,
  to: string,
  content: Record<string, unknown>,
  conversation: string,
) {
  const reaction = content.reaction as
    { message_id?: string; emoji?: string } | undefined;
  if (reaction) {
    if (
      !reaction.message_id ||
      !["👍", "❤️", "😂", "😮", "😢", "🙏", ""].includes(
        reaction.emoji ?? "invalid",
      )
    )
      throw new SafeError("Reação inválida.");
    return {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to: to.replace(/^\+/, ""),
      type: "reaction",
      reaction,
    };
  }
  const media = content.chat_media as { asset_id?: string } | undefined;
  const context = (content.context as { message_id?: string } | undefined)
    ?.message_id;
  const text = typeof content.text === "string" ? content.text : "";
  if (!media)
    return chatMessagePayload(to, "text", text, undefined, undefined, context);
  const { data: a, error } = await db
    .from("chat_media_assets")
    .select("*")
    .eq("organization_id", org)
    .eq("conversation_id", conversation)
    .eq("id", media.asset_id)
    .single();
  if (error || !a) throw new SafeError("Anexo indisponível nesta conversa.");
  assertChatPath(a.storage_path, org, conversation);
  const { data: file, error: fileError } = await db.storage
    .from("chat-media")
    .download(a.storage_path);
  if (fileError || !file)
    throw new SafeError("O arquivo privado não está disponível.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const spec = chatFileSpec(a.filename, bytes);
  if (
    (await chatHash(bytes)) !== a.sha256 ||
    spec.kind !== a.kind ||
    spec.mime !== a.mime_type
  )
    throw new SafeError("O arquivo mudou. Selecione-o novamente.");
  const meta = await credentials<{
    access_token: string;
    phone_number_id: string;
  }>(db, org, "meta:" + connection);
  if (meta.phone_number_id !== phoneId)
    throw new SafeError("Credenciais não correspondem ao número.");
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", spec.mime);
  form.append("file", new Blob([bytes], { type: spec.mime }), a.filename);
  let response: Response;
  try {
    response = await fetch(
      `${graphBase(await graphVersion(db, org))}/${phoneId}/media`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${meta.access_token}` },
        body: form,
        redirect: "error",
        signal: AbortSignal.timeout(20000),
      },
    );
  } catch {
    throw new SafeError(
      "Não foi possível preparar o anexo na Meta. Nenhuma mensagem foi enviada.",
      503,
    );
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || typeof result?.id !== "string")
    throw new SafeError(
      "A Meta recusou o arquivo. Confira o formato e o tamanho.",
      422,
    );
  return chatMessagePayload(to, a.kind, text, result.id, a.filename, context);
}
export function chatDownloadURL(value: string) {
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    (url.port && url.port !== "443") ||
    !(
      url.hostname === "lookaside.fbsbx.com" ||
      url.hostname.endsWith(".whatsapp.net") ||
      url.hostname.endsWith(".fbcdn.net")
    )
  )
    throw new SafeError("Origem da mídia não autorizada.", 403);
  return url;
}
export async function readChatMedia(db: DB, org: string, message: string) {
  const { data: m, error } = await db
    .from("messages")
    .select("id,conversation_id,type,content")
    .eq("organization_id", org)
    .eq("id", message)
    .single();
  if (
    error ||
    !m ||
    !["image", "audio", "video", "document", "sticker"].includes(m.type)
  )
    throw new SafeError("Mídia não encontrada.", 404);
  const co = await chatConversation(db, org, m.conversation_id);
  const asset = m.content?.chat_media?.asset_id;
  if (asset) {
    const { data: a } = await db
      .from("chat_media_assets")
      .select("*")
      .eq("organization_id", org)
      .eq("conversation_id", m.conversation_id)
      .eq("id", asset)
      .single();
    if (!a) throw new SafeError("Arquivo não encontrado.", 404);
    const { data: file, error } = await db.storage
      .from("chat-media")
      .download(a.storage_path);
    if (error || !file) throw new SafeError("Arquivo indisponível.", 404);
    return {
      bytes: new Uint8Array(await file.arrayBuffer()),
      mime: a.mime_type,
      filename: a.filename,
    };
  }
  const id = m.content?.[m.type]?.id;
  if (typeof id !== "string" || !/^\d{1,64}$/.test(id))
    throw new SafeError("Esta mensagem não contém uma mídia disponível.", 404);
  const meta = await credentials<{ access_token: string }>(
    db,
    org,
    "meta:" + co.connection_id,
  );
  const metadata = await fetch(
    `${graphBase(await graphVersion(db, org))}/${id}`,
    {
      headers: { Authorization: `Bearer ${meta.access_token}` },
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );
  const info = await metadata.json().catch(() => null);
  if (!metadata.ok || !info?.url)
    throw new SafeError(
      "A mídia expirou ou não está mais disponível na Meta.",
      404,
    );
  const url = chatDownloadURL(info.url);
  if (Number(info.file_size) > CHAT_FILE_MAX)
    throw new SafeError("Esta mídia excede o limite de 20 MB.", 413);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${meta.access_token}` },
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok || !response.body)
    throw new SafeError("Não foi possível baixar a mídia.", 404);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const part = await reader.read();
    if (part.done) break;
    size += part.value.length;
    if (size > CHAT_FILE_MAX) {
      await reader.cancel();
      throw new SafeError("Arquivo maior que 20 MB.", 413);
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const mime = String(info.mime_type ?? "application/octet-stream").split(
    ";",
  )[0];
  if (
    !/^(image\/(jpeg|png|webp)|audio\/(mpeg|ogg|mp4|aac|amr)|video\/(mp4|3gpp)|application\/(pdf|msword|vnd\.[a-z0-9.+-]+)|text\/plain)$/.test(
      mime,
    )
  )
    throw new SafeError("Formato de mídia não aceito.");
  return {
    bytes,
    mime,
    filename: chatFilename(
      m.content?.[m.type]?.filename ?? `arquivo-${m.type}`,
    ),
  };
}
