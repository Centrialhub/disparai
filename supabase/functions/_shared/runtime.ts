import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { decryptSecret, encryptSecret, graphBase } from "./security.ts";
export const env = (name: string) => Deno.env.get(name);
export const database = () =>
  createClient(env("SUPABASE_URL")!, env("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
export type DB = ReturnType<typeof database>;
export class SafeError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}
export async function rpc(
  db: DB,
  name: string,
  args: Record<string, unknown> = {},
) {
  const r = await db.rpc(name, args);
  if (r.error)
    throw new SafeError(
      "Operação de dados não concluída. Atualize e confira suas permissões.",
      409,
    );
  return r.data;
}
export async function credentials<T>(
  db: DB,
  org: string,
  kind: string,
): Promise<T> {
  const key = env("CREDENTIAL_ENCRYPTION_KEY");
  if (!key) throw new SafeError("Criptografia indisponível no backend.", 503);
  const value = await rpc(db, "load_integration_secret", {
    org,
    secret_kind: kind,
  });
  if (!value)
    throw new SafeError(
      `Configuração administrativa pendente no backend: ${kind.startsWith("meta:") || kind.startsWith("meta_phone:") ? "Meta deste número" : kind}.`,
      503,
    );
  return decryptSecret<T>(value, key);
}
export async function saveCredentials(
  db: DB,
  org: string,
  kind: string,
  value: unknown,
) {
  const key = env("CREDENTIAL_ENCRYPTION_KEY");
  if (!key) throw new SafeError("Criptografia indisponível.", 503);
  await rpc(db, "store_integration_secret", {
    org,
    secret_kind: kind,
    payload: await encryptSecret(value, key),
  });
}
export function cors(request: Request) {
  const origin = request.headers.get("origin");
  const allowed = (env("ALLOWED_ORIGINS") ?? "").split(",");
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    Vary: "Origin",
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
  };
  if (origin && allowed.includes(origin))
    headers["Access-Control-Allow-Origin"] = origin;
  return { headers, allowed: !origin || allowed.includes(origin) };
}
export async function authenticated(request: Request, db: DB, org: string) {
  if (!/^[a-f0-9-]{36}$/i.test(org ?? ""))
    throw new SafeError("Selecione uma empresa.");
  const token = request.headers.get("authorization");
  if (!token?.startsWith("Bearer "))
    throw new SafeError("Entre na sua conta.", 401);
  const { data, error } = await db.auth.getUser(token.slice(7));
  if (error || !data.user)
    throw new SafeError("Sessão inválida. Entre novamente.", 401);
  const { data: member } = await db
    .from("organization_members")
    .select("role")
    .eq("organization_id", org)
    .eq("user_id", data.user.id)
    .maybeSingle();
  let role = member?.role;
  if (!role && env("SUPABASE_ANON_KEY")) {
    const client = createClient(
      env("SUPABASE_URL")!,
      env("SUPABASE_ANON_KEY")!,
      {
        global: { headers: { Authorization: token } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    const result = await client.rpc("my_role", { org });
    role = result.data;
  }
  if (!role) throw new SafeError("Sem permissão para esta empresa.", 403);
  return { user: data.user, role };
}
export async function graphSend(
  db: DB,
  org: string,
  connection: string,
  phoneId: string,
  payload: unknown,
) {
  const meta = await credentials<{
    access_token: string;
    phone_number_id: string;
  }>(db, org, "meta:" + connection);
  if (meta.phone_number_id !== phoneId)
    throw new SafeError("Número e credenciais Meta não correspondem.");
  const base = graphBase(await graphVersion(db, org));
  const response = await fetch(`${base}/${phoneId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${meta.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
    redirect: "error",
  });
  // HTTP rejection is known; transport failures or missing IDs remain uncertain.
  if (!response.ok)
    throw new SafeError(
      `Meta recusou a mensagem (HTTP ${response.status}). Verifique o número, template e permissões.`,
      422,
    );
  const json = await response.json();
  const id = json.messages?.[0]?.id;
  if (typeof id !== "string") throw new Error("Resultado de envio incerto");
  return id;
}

export async function graphVersion(db: DB, org: string) {
  if (env("META_GRAPH_VERSION")) return env("META_GRAPH_VERSION")!;
  const app = await credentials<{ graph_version: string }>(db, org, "meta_app");
  if (!/^v\d+\.0$/.test(app.graph_version ?? ""))
    throw new SafeError("Configure a versão Graph do aplicativo Meta.");
  return app.graph_version;
}
