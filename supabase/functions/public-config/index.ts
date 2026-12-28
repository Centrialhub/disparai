// Only the public browser key is served here. Never read service-role/admin keys.
export function handler(request: Request): Response {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "content-type",
    "Content-Type": "application/json",
    "Cache-Control": "public, max-age=60",
    "X-Content-Type-Options": "nosniff",
  };
  if (request.method === "OPTIONS")
    return new Response(null, { headers, status: 204 });
  if (request.method !== "GET")
    return new Response(null, { headers, status: 405 });
  const key = Deno.env.get("PUBLIC_BROWSER_KEY");
  if (!key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key))
    return new Response(
      JSON.stringify({ error: "Configuração indisponível." }),
      {
        status: 503,
        headers: { ...headers, "Cache-Control": "no-store" },
      },
    );
  return new Response(
    JSON.stringify({
      url: "https://benxvkkscvnouuosdtyx.supabase.co",
      publishableKey: key,
    }),
    { headers },
  );
}
if (import.meta.main) Deno.serve(handler);
