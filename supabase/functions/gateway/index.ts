import { createClient } from "npm:@supabase/supabase-js@2.121.0";
import { z } from "npm:zod@4.6.7";
import {
  decryptSecret,
  encryptSecret,
  graphBase,
  isPublicIp,
  trustedEvolutionOrigin,
} from "../_shared/security.ts";
import {
  EvolutionContractError,
  validatedEvolutionVersion,
  assertEvolutionReadPath,
  authorizedEvolutionInstance,
  evolutionEligibility,
  evolutionConnectionMetadata,
  assertEvolutionMetaIdentity,
} from "../_shared/evolution.ts";
const env = (name: string) => Deno.env.get(name);
const uuid = z.uuid();
const base = z.object({ organization_id: uuid });
const schemas = {
  "evolution.configure": base.extend({
    url: z.url(),
    api_key: z.string().min(1).max(4096),
    instance_names: z
      .array(z.string().regex(/^[\w.-]{1,100}$/))
      .min(1)
      .max(100),
  }),
  "evolution.sync": base,
  "evolution.create": base.extend({
    instance_name: z.string().regex(/^[\w.-]{1,100}$/),
    access_token: z.string().min(1).max(4096),
    phone_number_id: z.string().regex(/^\d{1,30}$/),
    waba_id: z.string().regex(/^\d{1,30}$/),
    confirmed: z.literal(true),
  }),
  "meta.configure": base.extend({
    connection_id: uuid,
    access_token: z.string().min(1).max(4096),
    phone_number_id: z.string().regex(/^\d{1,30}$/),
    waba_id: z.string().regex(/^\d{1,30}$/),
  }),
  "templates.sync": base.extend({ connection_id: uuid }),
  "templates.delete": base.extend({
    connection_id: uuid,
    template_id: uuid,
    confirmed: z.literal(true),
  }),
  "templates.create": base.extend({
    connection_id: uuid,
    template: z.object({
      name: z.string().regex(/^[a-z0-9_]{1,512}$/),
      category: z.enum(["MARKETING", "UTILITY", "AUTHENTICATION"]),
      language: z.enum(["pt_BR", "en_US", "es"]),
      components: z
        .array(
          z
            .object({ type: z.enum(["HEADER", "BODY", "FOOTER", "BUTTONS"]) })
            .catchall(z.unknown()),
        )
        .min(1)
        .max(4)
        .refine(
          (cs) =>
            cs.filter((c) => c.type === "BODY").length === 1 &&
            new Set(cs.map((c) => c.type)).size === cs.length,
        ),
    }),
  }),
};
type Evo = { url: string; api_key: string; instance_names: string[] };
type Meta = { access_token: string; phone_number_id: string; waba_id: string };
class PublicError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
async function requestJson(
  url: string,
  headers: Record<string, string>,
  body?: unknown,
) {
  const r = await fetch(url, {
    method: body ? "POST" : "GET",
    headers: { ...headers, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!r.ok)
    throw new PublicError(
      `O provedor recusou a operação (HTTP ${r.status}). Verifique versão, credenciais e permissões.`,
      502,
    );
  const text = await r.text();
  if (text.length > 4_000_000)
    throw new PublicError("Resposta excede o limite seguro.", 502);
  return JSON.parse(text);
}
async function checkDns(origin: string) {
  const hostname = new URL(origin).hostname;
  const ips = [
    ...(await Deno.resolveDns(hostname, "A")),
    ...(await Deno.resolveDns(hostname, "AAAA").catch(() => [])),
  ];
  if (!ips.length || ips.some((ip) => !isPublicIp(ip)))
    throw new PublicError(
      "A Evolution deve resolver exclusivamente para endereços públicos.",
    );
}
export async function handler(req: Request): Promise<Response> {
  const origin = req.headers.get("origin");
  const origins = (env("ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Vary: "Origin",
    "Access-Control-Allow-Headers":
      "authorization, apikey, x-client-info, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
  };
  if (origin && origins.includes(origin))
    headers["Access-Control-Allow-Origin"] = origin;
  const respond = (data: unknown, status = 200) =>
    new Response(JSON.stringify(data), { status, headers });
  if (origin && !origins.includes(origin))
    return respond({ error: "Origem não autorizada." }, 403);
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  if (req.method !== "POST")
    return respond({ error: "Método não permitido." }, 405);
  try {
    const token = req.headers.get("authorization");
    if (!token?.startsWith("Bearer "))
      throw new PublicError("Autenticação necessária.", 401);
    const db = createClient(
      env("SUPABASE_URL")!,
      env("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const {
      data: { user },
      error: authError,
    } = await db.auth.getUser(token.slice(7));
    if (authError || !user) throw new PublicError("Sessão inválida.", 401);
    const raw = await req.text();
    if (raw.length > 32000)
      throw new PublicError("Requisição excede o limite.", 413);
    const input = JSON.parse(raw);
    const action = input.action as keyof typeof schemas;
    if (!Object.hasOwn(schemas, action))
      throw new PublicError("Operação não suportada.");
    const parsed = schemas[action].safeParse(input);
    if (!parsed.success)
      throw new PublicError("Campos inválidos. Confira as informações.");
    const org = parsed.data.organization_id;
    const { data: member, error: memberError } = await db
      .from("organization_members")
      .select("role")
      .eq("organization_id", org)
      .eq("user_id", user.id)
      .maybeSingle();
    let admin = member?.role === "admin";
    if (!member && !memberError && env("SUPABASE_ANON_KEY")) {
      const client = createClient(
        env("SUPABASE_URL")!,
        env("SUPABASE_ANON_KEY")!,
        {
          global: { headers: { Authorization: token } },
          auth: { persistSession: false, autoRefreshToken: false },
        },
      );
      const result = await client.rpc("my_role", { org });
      admin = result.data === "admin";
    }
    if (memberError || !admin)
      throw new PublicError(
        "Apenas administradores da empresa podem gerenciar integrações.",
        403,
      );
    const key = env("CREDENTIAL_ENCRYPTION_KEY");
    if (!key)
      throw new PublicError(
        "Criptografia de credenciais não configurada no backend.",
        503,
      );
    async function store(kind: string, value: unknown) {
      const { error } = await db.rpc("store_integration_secret", {
        org,
        secret_kind: kind,
        payload: await encryptSecret(value, key!),
      });
      if (error) throw new Error("Secret persistence failed");
    }
    async function load<T>(kind: string): Promise<T> {
      const { data, error } = await db.rpc("load_integration_secret", {
        org,
        secret_kind: kind,
      });
      if (error || !data)
        throw new PublicError(
          "Configure as credenciais desta integração antes de continuar.",
        );
      return decryptSecret<T>(data, key!);
    }
    async function audit(event: string, id?: string) {
      const { error } = await db.from("audit_logs").insert({
        organization_id: org,
        actor_id: user!.id,
        action: event,
        entity_type: "integration",
        entity_id: id ?? null,
      });
      if (error) throw new Error("Audit persistence failed");
    }
    async function evolution(config: Evo, path: string) {
      assertEvolutionReadPath(path);
      const url = trustedEvolutionOrigin(
        config.url,
        env("EVOLUTION_ALLOWED_ORIGIN"),
      );
      await checkDns(url);
      return requestJson(url + path, { apikey: config.api_key });
    }
    async function verifyVersion(config: Evo) {
      const info = await evolution(config, "/");
      return validatedEvolutionVersion(info, env("EVOLUTION_EXPECTED_VERSION"));
    }
    async function authorizedInstances(config: Evo) {
      const result = [];
      const names = [...new Set(config.instance_names)];
      for (let index = 0; index < names.length; index += 5) {
        const group = await Promise.all(
          names
            .slice(index, index + 5)
            .map(async (name) =>
              authorizedEvolutionInstance(
                await evolution(
                  config,
                  "/instance/fetchInstances?instanceName=" +
                    encodeURIComponent(name),
                ),
                name,
              ),
            ),
        );
        result.push(...group);
      }
      return result;
    }
    async function graph(config: Meta, path: string, body?: unknown) {
      return requestJson(
        graphBase(
          env("META_GRAPH_VERSION") ??
            (await load<{ graph_version: string }>("meta_app")).graph_version,
        ) + path,
        { Authorization: `Bearer ${config.access_token}` },
        body,
      );
    }
    async function connection(id: string) {
      const { data, error } = await db
        .from("connections")
        .select("id,instance_name,waba_id,phone_number_id")
        .eq("organization_id", org)
        .eq("id", id)
        .single();
      if (error || !data)
        throw new PublicError("Número não encontrado nesta empresa.", 404);
      return data;
    }
    if (action === "evolution.configure") {
      const data = schemas[action].parse(input);
      const config: Evo = {
        url: trustedEvolutionOrigin(data.url, env("EVOLUTION_ALLOWED_ORIGIN")),
        api_key: data.api_key,
        instance_names: data.instance_names,
      };
      const version = await verifyVersion(config);
      const eligible = evolutionEligibility(await authorizedInstances(config));
      await store("evolution", config);
      await audit(action);
      return respond({
        version,
        authenticated: true,
        official_count: eligible.official.length,
        skipped: eligible.skipped,
        read_only: env("EVOLUTION_READ_ONLY") !== "false",
      });
    }
    if (action === "evolution.create") {
      if (env("EVOLUTION_READ_ONLY") !== "false")
        throw new PublicError(
          "Esta implantação consulta somente instâncias existentes. A criação de instâncias Evolution está bloqueada.",
          403,
        );
      const data = schemas[action].parse(input);
      const config = await load<Evo>("evolution");
      const version = await verifyVersion(config);
      if (!config.instance_names.includes(data.instance_name))
        throw new PublicError(
          "Inclua o novo nome na lista de instâncias autorizadas antes de criar.",
        );
      const all = await evolution(config, "/instance/fetchInstances");
      if (!Array.isArray(all))
        throw new PublicError("Formato Evolution incompatível.", 502);
      if (all.some((i) => i.name === data.instance_name))
        throw new PublicError(
          "Esta instância já existe. Nenhuma alteração foi realizada. Sincronize para consultar.",
        );
      const meta: Meta = {
        access_token: data.access_token,
        phone_number_id: data.phone_number_id,
        waba_id: data.waba_id,
      };
      const phones = await graph(
        meta,
        `/${meta.waba_id}/phone_numbers?fields=id&limit=100`,
      );
      if (
        !phones.data?.some((p: { id: string }) => p.id === meta.phone_number_id)
      )
        throw new PublicError("Phone Number ID não pertence à WABA informada.");
      const url = trustedEvolutionOrigin(
        config.url,
        env("EVOLUTION_ALLOWED_ORIGIN"),
      );
      await checkDns(url);
      await audit("evolution.create.requested");
      const result = await requestJson(
        url + "/instance/create",
        { apikey: config.api_key },
        {
          instanceName: data.instance_name,
          integration: "WHATSAPP-BUSINESS",
          token: meta.access_token,
          number: meta.phone_number_id,
          businessId: meta.waba_id,
          qrcode: false,
        },
      );
      if (!result.instance)
        throw new PublicError(
          "Criação não confirmada. Sincronize antes de qualquer nova tentativa.",
          502,
        );
      const { data: record, error } = await db
        .from("connections")
        .insert({
          organization_id: org,
          name: data.instance_name,
          instance_name: data.instance_name,
          phone_number_id: meta.phone_number_id,
          waba_id: meta.waba_id,
          status: "unverified",
          version,
        })
        .select("id")
        .single();
      if (error || !record)
        throw new PublicError(
          "Instância criada no provedor; persistência local não confirmada. Sincronize antes de repetir.",
          502,
        );
      await store("meta:" + record.id, meta);
      await audit(action, record.id);
      return respond({ ok: true });
    }
    if (action === "evolution.sync") {
      const config = await load<Evo>("evolution");
      const version = await verifyVersion(config);
      const eligible = evolutionEligibility(await authorizedInstances(config));
      const records = eligible.official.map((instance) =>
        evolutionConnectionMetadata(instance, org, version),
      );
      if (eligible.skipped.length) {
        const { error } = await db
          .from("connections")
          .update({ status: "unverified" })
          .eq("organization_id", org)
          .eq("provider", "evolution")
          .in(
            "instance_name",
            eligible.skipped.map((i) => i.name),
          );
        if (error) throw new Error("Connection status persistence failed");
      }
      if (records.length) {
        const { data: localConnections, error: lookupError } = await db
          .from("connections")
          .select("instance_name,provider,waba_id,phone_number_id")
          .eq("organization_id", org)
          .in(
            "instance_name",
            records.map((r) => r.instance_name),
          );
        if (lookupError) throw new Error("Connection lookup failed");
        if (localConnections?.some((row) => row.provider !== "evolution"))
          throw new PublicError(
            "Um nome de instância coincide com outra conexão local. Nenhuma instância Evolution foi alterada.",
            409,
          );
        const persisted = records.map((record) => {
          const previous = localConnections?.find(
            (row) => row.instance_name === record.instance_name,
          );
          return {
            ...record,
            phone_number_id:
              record.phone_number_id ?? previous?.phone_number_id ?? null,
            waba_id: record.waba_id ?? previous?.waba_id ?? null,
          };
        });
        const { error } = await db
          .from("connections")
          .upsert(persisted, { onConflict: "organization_id,instance_name" });
        if (error) throw new Error("Connection persistence failed");
      }
      await audit(action);
      return respond({
        count: records.length,
        version,
        skipped: eligible.skipped,
        read_only: env("EVOLUTION_READ_ONLY") !== "false",
      });
    }
    if (action === "meta.configure") {
      const data = schemas[action].parse(input);
      const target = await connection(data.connection_id);
      const evo = await load<Evo>("evolution");
      await verifyVersion(evo);
      const existing = await evolution(
        evo,
        "/instance/fetchInstances?instanceName=" +
          encodeURIComponent(target.instance_name),
      );
      const instance = authorizedEvolutionInstance(
        existing,
        target.instance_name,
      );
      assertEvolutionMetaIdentity(instance, data.phone_number_id, data.waba_id);
      const config: Meta = {
        access_token: data.access_token,
        phone_number_id: data.phone_number_id,
        waba_id: data.waba_id,
      };
      // Verify account/phone relationship; never accept an unrelated phone ID with a working token.
      const phones = await graph(
        config,
        `/${config.waba_id}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating&limit=100`,
      );
      const phone = phones.data?.find(
        (p: { id: string }) => p.id === config.phone_number_id,
      );
      if (!phone)
        throw new PublicError(
          "O número não pertence à WABA informada ou não está na primeira página de resultados.",
        );
      await store("meta:" + data.connection_id, config);
      const { error } = await db
        .from("connections")
        .update({
          waba_id: config.waba_id,
          phone_number_id: config.phone_number_id,
          phone: phone.display_phone_number ?? null,
          business_name: phone.verified_name ?? null,
          quality: phone.quality_rating ?? null,
        })
        .eq("organization_id", org)
        .eq("id", data.connection_id);
      if (error) throw new Error("Meta persistence failed");
      await audit(action, data.connection_id);
      return respond({ ok: true });
    }
    const data = schemas[action].parse(input) as {
      organization_id: string;
      connection_id: string;
    };
    await connection(data.connection_id);
    const meta = await load<Meta>("meta:" + data.connection_id);
    if (action === "templates.delete") {
      const parameters = schemas["templates.delete"].parse(input);
      const { data: target } = await db
        .from("templates")
        .select("id,name,remote_id")
        .eq("organization_id", org)
        .eq("connection_id", data.connection_id)
        .eq("id", parameters.template_id)
        .single();
      if (!target?.remote_id)
        throw new PublicError("Template remoto não encontrado.");
      const { count } = await db
        .from("campaigns")
        .select("id", { count: "exact", head: true })
        .eq("organization_id", org)
        .eq("template_id", target.id)
        .in("status", ["queued", "scheduled", "running", "paused"]);
      if (count)
        throw new PublicError(
          "Cancele campanhas ativas deste template antes de excluir.",
        );
      const response = await fetch(
        graphBase(
          env("META_GRAPH_VERSION") ??
            (await load<{ graph_version: string }>("meta_app")).graph_version,
        ) +
          `/${meta.waba_id}/message_templates?hsm_id=${encodeURIComponent(target.remote_id)}&name=${encodeURIComponent(target.name)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${meta.access_token}` },
          redirect: "error",
          signal: AbortSignal.timeout(15000),
        },
      );
      if (!response.ok)
        throw new PublicError(
          `A Meta recusou a exclusão (HTTP ${response.status}).`,
          502,
        );
      const result = await response.json();
      if (result.success !== true)
        throw new PublicError("Exclusão não confirmada pela Meta.", 502);
      const { error } = await db
        .from("templates")
        .update({ status: "DELETED" })
        .eq("id", target.id)
        .eq("organization_id", org);
      if (error) throw new Error("Persistence failed");
      await audit(action, target.id);
      return respond({ deleted: true });
    }
    if (action === "templates.sync") {
      let cursor: string | undefined;
      let count = 0;
      const seen = new Set<string>();
      const snapshot: unknown[] = [];
      for (let page = 0; page < 20; page++) {
        const result = await graph(
          meta,
          `/${meta.waba_id}/message_templates?fields=id,name,status,category,language,components&limit=100${cursor ? "&after=" + encodeURIComponent(cursor) : ""}`,
        );
        if (!Array.isArray(result.data))
          throw new PublicError("Resposta Meta incompatível.", 502);
        snapshot.push(...result.data);
        count += result.data.length;
        if (!result.paging?.next) break;
        cursor = result.paging?.cursors?.after;
        if (!cursor || seen.has(cursor) || page === 19)
          throw new PublicError(
            "Sincronização parcial: limite de paginação atingido. Revise o backend antes de usar templates.",
            409,
          );
        seen.add(cursor);
      }
      const { error } = await db.rpc("sync_template_snapshot", {
        org,
        connection: data.connection_id,
        snapshot,
      });
      if (error) throw new Error("Template persistence failed");
      await audit(action, data.connection_id);
      return respond({ count });
    }
    if (action === "templates.create") {
      const v = schemas[action].parse(input);
      const result = await graph(
        meta,
        `/${meta.waba_id}/message_templates`,
        v.template,
      );
      if (!result.id)
        throw new PublicError(
          "A Meta não confirmou a criação. Não repita automaticamente; sincronize para conferir.",
          502,
        );
      await audit(action, data.connection_id);
      return respond({
        id: String(result.id),
        status: result.status ?? "PENDING",
      });
    }
    throw new PublicError("Operação não suportada.");
  } catch (error) {
    if (error instanceof PublicError || error instanceof EvolutionContractError)
      return respond({ error: error.message }, error.status);
    if (error instanceof SyntaxError)
      return respond({ error: "JSON inválido." }, 400);
    return respond(
      {
        error:
          "Operação não confirmada. Confira a configuração e o estado no provedor antes de tentar novamente.",
      },
      500,
    );
  }
}

if (import.meta.main) Deno.serve(handler);
