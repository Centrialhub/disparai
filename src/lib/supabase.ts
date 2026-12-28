import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
export const configured = !!url && !!key;
export const supabase = configured ? createClient(url, key) : null;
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
