import { createClient, FunctionsHttpError } from "@supabase/supabase-js";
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
export const gateway = (
  action: string,
  payload: Record<string, unknown> = {},
) => invoke("gateway", action, payload);
export async function invoke(
  functionName: string,
  action: string,
  payload: Record<string, unknown> = {},
) {
  if (!supabase) throw new Error("Entre na sua conta e selecione uma empresa.");
  const { data, error } = await supabase.functions.invoke(functionName, {
    body: { action, ...payload },
  });
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const details = await error.context.json().catch(() => null);
      if (typeof details?.error === "string" && details.error.length <= 600)
        throw new Error(details.error);
    }
    throw new Error(
      "Não foi possível alcançar o backend. Confira sua conexão e tente novamente.",
    );
  }
  if (data?.error) throw new Error(data.error);
  return data;
}
