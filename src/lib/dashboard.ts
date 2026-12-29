import { supabase } from "./supabase";
export type DashboardOverview = {
  updated_at: string;
  totals: Record<string, number>;
  campaigns: Record<string, number>;
  queue: Record<string, number>;
  recipients: Record<string, number>;
  service: Record<string, number>;
  connections: { total: number; open: number };
  recent: {
    id: string;
    name: string;
    status: string;
    created_at: string;
    total: number;
    delivered: number;
    failed: number;
  }[];
};
// Existing authenticated, company-scoped APIs only. Exact HEAD counts avoid downloading
// contact/message history or silently truncating metrics at the row pagination limit.
export async function loadDashboardOverview(
  org: string,
): Promise<DashboardOverview> {
  const db = supabase;
  if (!db) throw new Error("Dados indisponíveis");
  const recent = await db
    .from("campaigns")
    .select("id,name,status,created_at")
    .eq("organization_id", org)
    .order("created_at", { ascending: false })
    .order("id")
    .limit(5);
  if (recent.error) throw recent.error;
  type Spec = {
    key: string;
    table: string;
    status?: string | string[];
    control?: string;
    campaign?: string;
  };
  const specs: Spec[] = [
    ...["campaigns", "messages", "contacts", "conversations"].map((table) => ({
      key: `totals.${table}`,
      table,
    })),
    ...["queued", "scheduled", "running"].map((status) => ({
      key: `campaigns.${status}`,
      table: "campaigns",
      status,
    })),
    ...["pending", "leased", "uncertain"].map((status) => ({
      key: `queue.${status}`,
      table: "message_queue",
      status,
    })),
    ...["sent", "delivered", "read", "responded", "failed"].map((status) => ({
      key: `recipients.${status}`,
      table: "campaign_recipients",
      status,
    })),
    ...["human", "ai"].map((control) => ({
      key: `service.${control}`,
      table: "conversations",
      control,
    })),
    { key: "connections.total", table: "connections" },
    { key: "connections.open", table: "connections", status: "open" },
    ...(recent.data ?? []).flatMap((c) => [
      {
        key: `recent.${c.id}.total`,
        table: "campaign_recipients",
        campaign: c.id,
      },
      {
        key: `recent.${c.id}.delivered`,
        table: "campaign_recipients",
        campaign: c.id,
        status: ["delivered", "read", "responded"],
      },
      {
        key: `recent.${c.id}.failed`,
        table: "campaign_recipients",
        campaign: c.id,
        status: "failed",
      },
    ]),
  ];
  const counts: Record<string, number> = {};
  let next = 0;
  // Bound database concurrency, including organizations with a long campaign history.
  await Promise.all(
    Array.from({ length: Math.min(5, specs.length) }, async () => {
      while (next < specs.length) {
        const s = specs[next++];
        let query = db
          .from(s.table)
          .select("id", { count: "exact", head: true })
          .eq("organization_id", org);
        if (s.campaign) query = query.eq("campaign_id", s.campaign);
        if (s.control) query = query.eq("control", s.control);
        if (Array.isArray(s.status)) query = query.in("status", s.status);
        else if (s.status) query = query.eq("status", s.status);
        const result = await query;
        if (result.error) throw result.error;
        if (result.count === null) throw new Error("Contagem indisponível");
        counts[s.key] = result.count;
      }
    }),
  );
  const group = (name: string) =>
    Object.fromEntries(
      Object.entries(counts)
        .filter(([key]) => key.startsWith(name + "."))
        .map(([key, value]) => [key.slice(name.length + 1), value]),
    );
  return {
    updated_at: new Date().toISOString(),
    totals: group("totals"),
    campaigns: group("campaigns"),
    queue: group("queue"),
    recipients: group("recipients"),
    service: group("service"),
    connections: {
      total: counts["connections.total"],
      open: counts["connections.open"],
    },
    recent: (recent.data ?? []).map((c) => ({
      ...c,
      total: counts[`recent.${c.id}.total`],
      delivered: counts[`recent.${c.id}.delivered`],
      failed: counts[`recent.${c.id}.failed`],
    })),
  };
}
