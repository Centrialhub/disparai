import { credentials, graphVersion, SafeError, type DB } from "./runtime.ts";
export const IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export function imageMime(bytes: Uint8Array): "image/jpeg" | "image/png" {
  if (!bytes.length || bytes.length > IMAGE_MAX_BYTES)
    throw new SafeError("A imagem deve ter no máximo 5 MB.");
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
    return "image/jpeg";
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((n, i) => bytes[i] === n))
    return "image/png";
  throw new SafeError("Arquivo inválido. Envie uma imagem JPEG ou PNG.");
}
export function assertMediaPath(path: string, org: string) {
  if (
    !/^[a-f0-9-]{36}\/campaigns\/[a-f0-9-]{36}\.(?:jpg|jpeg|png)$/.test(path) ||
    path.split("/")[0] !== org
  )
    throw new SafeError(
      "A imagem deve pertencer ao armazenamento privado desta empresa.",
      403,
    );
}
export async function prepareImage(
  db: DB,
  org: string,
  connection: string,
  path: string,
  actor: string | null = null,
  expectedHash?: string,
) {
  assertMediaPath(path, org);
  const { data: co, error: coError } = await db
    .from("connections")
    .select("id,phone_number_id,status")
    .eq("organization_id", org)
    .eq("id", connection)
    .single();
  if (coError || co?.status !== "open" || !co.phone_number_id)
    throw new SafeError(
      "Selecione um número oficial com credenciais verificadas.",
    );
  const { data: file, error: fileError } = await db.storage
    .from("media")
    .download(path);
  if (fileError || !file)
    throw new SafeError(
      "Não foi possível ler a imagem privada. Envie o arquivo novamente.",
    );
  const bytes = new Uint8Array(await file.arrayBuffer()),
    mime = imageMime(bytes);
  const hash = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  if (expectedHash && hash !== expectedHash)
    throw new SafeError(
      "A imagem original foi alterada. Selecione novamente o arquivo na campanha.",
    );
  const { data: existing } = await db
    .from("campaign_media")
    .select("*")
    .eq("organization_id", org)
    .eq("connection_id", connection)
    .eq("storage_path", path)
    .maybeSingle();
  if (
    existing &&
    existing.sha256 === hash &&
    new Date(existing.expires_at).getTime() > Date.now()
  )
    return existing;
  const meta = await credentials<{
    access_token: string;
    phone_number_id: string;
  }>(db, org, "meta:" + connection);
  if (meta.phone_number_id !== co.phone_number_id)
    throw new SafeError(
      "Credenciais e número da imagem não correspondem.",
      403,
    );
  const form = new FormData();
  form.append("messaging_product", "whatsapp");
  form.append("type", mime);
  form.append(
    "file",
    new Blob([bytes], { type: mime }),
    path.split("/").pop()!,
  );
  let response: Response;
  try {
    response = await fetch(
      `https://graph.facebook.com/${await graphVersion(db, org)}/${co.phone_number_id}/media`,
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
      "Upload da imagem na Meta não confirmado. Tente preparar a imagem novamente.",
      503,
    );
  }
  const result = await response.json().catch(() => null);
  if (
    !response.ok ||
    typeof result?.id !== "string" ||
    !/^\d{1,64}$/.test(result.id)
  )
    throw new SafeError(
      `A Meta recusou a imagem (HTTP ${response.status}). Confira o arquivo e as permissões do número.`,
      422,
    );
  const { data: saved, error } = await db
    .from("campaign_media")
    .upsert(
      {
        organization_id: org,
        connection_id: connection,
        storage_path: path,
        provider_media_id: result.id,
        mime_type: mime,
        file_size: bytes.length,
        sha256: hash,
        expires_at: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
        created_by: actor ?? existing?.created_by ?? null,
      },
      { onConflict: "organization_id,connection_id,storage_path" },
    )
    .select("*")
    .single();
  if (error || !saved)
    throw new SafeError(
      "Imagem enviada à Meta, mas o registro local não foi confirmado. Prepare novamente antes de enviar.",
      409,
    );
  return saved;
}
export async function campaignVariables(
  db: DB,
  org: string,
  connection: string,
  template: { components: { type: string; format?: string }[] },
  variables: Record<string, string>,
): Promise<Record<string, string>> {
  if (
    !template.components.some(
      (c) => c.type === "HEADER" && c.format === "IMAGE",
    )
  )
    return variables;
  const asset = variables.HEADER_MEDIA_ASSET;
  if (!/^[a-f0-9-]{36}$/i.test(asset ?? ""))
    throw new SafeError(
      "Selecione e prepare a imagem de cabeçalho da campanha.",
    );
  const { data: media, error } = await db
    .from("campaign_media")
    .select("*")
    .eq("organization_id", org)
    .eq("connection_id", connection)
    .eq("id", asset)
    .single();
  if (error || !media)
    throw new SafeError(
      "Imagem não encontrada para esta empresa e este número.",
      403,
    );
  const ready =
    new Date(media.expires_at).getTime() > Date.now()
      ? media
      : await prepareImage(
          db,
          org,
          connection,
          media.storage_path,
          null,
          media.sha256,
        );
  return { ...variables, HEADER_MEDIA_ID: ready.provider_media_id };
}
