import { createClient } from "@supabase/supabase-js";
import { loadPublicConfig } from "./public-config";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export let configured = !!url && !!key;
export let supabase = configured ? createClient(url, key) : null;

export async function initializeSupabase() {
  if (configured || !import.meta.env.PROD) return;
  const config = await loadPublicConfig();
  supabase = createClient(config.url, config.key);
  configured = true;
}
export async function gateway(
  action: string,
  payload: Record<string, unknown> = {},
) {
  if (!supabase) throw new Error("Configure o novo projeto Supabase.");
  const { data, error } = await supabase.functions.invoke("gateway", {
    body: { action, ...payload },
  });
  if (error)
    throw new Error(
      "Operação não concluída. Verifique a configuração e os logs seguros do backend.",
    );
  if (data?.error) throw new Error(data.error);
  return data;
}
