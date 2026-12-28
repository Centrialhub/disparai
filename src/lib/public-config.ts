export const PUBLIC_CONFIG_URL =
  "https://benxvkkscvnouuosdtyx.supabase.co/functions/v1/public-config";
export const PROJECT_URL = "https://benxvkkscvnouuosdtyx.supabase.co";

export function parsePublicConfig(value: unknown) {
  const config = value as { url?: unknown; publishableKey?: unknown } | null;
  if (
    config?.url !== PROJECT_URL ||
    typeof config.publishableKey !== "string" ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(config.publishableKey)
  )
    throw new Error("Configuração pública indisponível.");
  return { url: PROJECT_URL, key: config.publishableKey };
}

export async function loadPublicConfig(fetcher: typeof fetch = fetch) {
  const response = await fetcher(PUBLIC_CONFIG_URL, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Configuração pública indisponível.");
  return parsePublicConfig(await response.json());
}
