import { useCallback, useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { PageHead, Panel, Field, Loading } from "../components/common";
import { Button } from "../components/ui/button";
import { callRpc } from "../lib/operations";
import { useRows } from "../lib/data";
import { downloadCsv } from "../lib/utils";
type Summary = {
  campaigns: number;
  outbound: number;
  delivered: number;
  read: number;
  inbound: number;
  failed: number;
  human: number;
  ai: number;
  qualified: number;
  tokens: number;
  ai_cost: number;
  meta_cost: number | null;
  campaign_results: Record<string, unknown>[];
  by_number: Record<string, unknown>[];
  by_agent: Record<string, unknown>[];
};
export function Reports({ org }: { org: string | null }) {
  const today = new Date();
  const first = new Date(today);
  first.setDate(first.getDate() - 30);
  const [since, setSince] = useState(first.toLocaleDateString("en-CA")),
    [until, setUntil] = useState(today.toLocaleDateString("en-CA")),
    [connection, setConnection] = useState(""),
    [campaign, setCampaign] = useState(""),
    [agent, setAgent] = useState("");
  const { rows: connections } = useRows("connections", org),
    { rows: campaigns } = useRows("campaigns", org),
    { rows: agents } = useRows("ai_agents", org);
  const [state, setState] = useState<{
    key: string;
    data: Summary | null;
    error: string;
    loading: boolean;
  }>({ key: "", data: null, error: "", loading: false });
  const key = [org, since, until, connection, campaign, agent].join(":");
  const load = useCallback(async () => {
    if (!org) return;
    setState({ key, data: null, error: "", loading: true });
    try {
      const end = new Date(until + "T00:00:00");
      end.setDate(end.getDate() + 1);
      const data = await callRpc("report_summary", {
        org,
        since: new Date(since + "T00:00:00").toISOString(),
        until_time: end.toISOString(),
        connection: connection || null,
        campaign: campaign || null,
        agent: agent || null,
      });
      setState({ key, data, error: "", loading: false });
    } catch (e) {
      setState({
        key,
        data: null,
        error: e instanceof Error ? e.message : "Relatório indisponível.",
        loading: false,
      });
    }
  }, [org, since, until, connection, campaign, agent, key]);
  useEffect(() => {
    void load();
  }, [load]);
  const data = state.key === key ? state.data : null;
  const percent = (n: number, d: number) =>
    d ? `${((n / d) * 100).toFixed(1)}%` : "—";
  return (
    <>
      <PageHead
        title="Relatórios"
        description="Indicadores calculados no banco a partir dos registros reais da empresa."
        action={
          <div className="actions">
            <Button
              variant="outline"
              disabled={!org || state.loading}
              onClick={() => void load()}
            >
              <RefreshCw size={16} />
              Atualizar
            </Button>
            <Button
              disabled={!data}
              onClick={() =>
                data &&
                downloadCsv("relatorio-dispare360.csv", [
                  {
                    inicio: since,
                    fim: until,
                    ...Object.fromEntries(
                      Object.entries(data).filter(([, v]) => !Array.isArray(v)),
                    ),
                  },
                ])
              }
            >
              <Download size={16} />
              Exportar CSV
            </Button>
          </div>
        }
      />
      <div className="panel table-toolbar report-filters">
        <Field label="De">
          <input
            type="date"
            value={since}
            onChange={(e) => setSince(e.target.value)}
          />
        </Field>
        <Field label="Até">
          <input
            type="date"
            value={until}
            onChange={(e) => setUntil(e.target.value)}
          />
        </Field>
        {[
          ["Número", connections, connection, setConnection],
          ["Campanha", campaigns, campaign, setCampaign],
          ["Agente", agents, agent, setAgent],
        ].map(([label, rows, value, setter]) => (
          <Field label={label as string} key={label as string}>
            <select
              value={value as string}
              onChange={(e) => (setter as (s: string) => void)(e.target.value)}
            >
              <option value="">Todos</option>
              {(rows as typeof connections).map((r) => (
                <option key={r.id} value={r.id}>
                  {String(r.name)}
                </option>
              ))}
            </select>
          </Field>
        ))}
      </div>
      {!org && (
        <p className="notice">
          Selecione uma empresa para consultar os indicadores.
        </p>
      )}
      {state.key === key && state.error && (
        <p role="alert" className="notice error">
          {state.error}
        </p>
      )}
      {state.loading ? (
        <Loading />
      ) : (
        <>
          <div className="stats-grid">
            {[
              ["Campanhas criadas", data?.campaigns],
              ["Mensagens enviadas", data?.outbound],
              ["Entregues", data?.delivered],
              ["Lidas", data?.read],
              ["Mensagens recebidas", data?.inbound],
              ["Falhas registradas", data?.failed],
              ["Em atendimento humano agora", data?.human],
              ["Em atendimento por IA agora", data?.ai],
              ["Leads qualificados agora", data?.qualified],
              ["Tokens consumidos", data?.tokens],
              ["Consumo IA estimado (USD)", data?.ai_cost?.toFixed(4)],
              [
                "Custo Meta estimado",
                data?.meta_cost == null
                  ? "Tarifa não configurada"
                  : data.meta_cost.toFixed(2),
              ],
            ].map(([label, value]) => (
              <div className="stat-card" key={label}>
                <span>{label}</span>
                <strong>{value ?? "—"}</strong>
              </div>
            ))}
          </div>
          <p className="notice">
            Mensagens e consumo respeitam o período. Atendimentos e qualificação
            mostram o estado atual dos registros filtrados. Entrega:{" "}
            {data ? percent(data.delivered, data.outbound) : "—"} · Leitura:{" "}
            {data ? percent(data.read, data.outbound) : "—"}. Estimativas usam
            as tarifas configuradas e não substituem a cobrança do provedor.
          </p>
          <Panel title="Resultados por campanha">
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Campanha",
                      "Total",
                      "Pendentes",
                      "Enviados",
                      "Entregues",
                      "Lidos",
                      "Respondidos",
                      "Falhas",
                      "Descadastros",
                    ].map((c) => (
                      <th key={c}>{c}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {data?.campaign_results.map((r) => (
                    <tr key={String(r.id)}>
                      {[
                        "name",
                        "total",
                        "pending",
                        "sent",
                        "delivered",
                        "read",
                        "responded",
                        "failed",
                        "opted_out",
                      ].map((k) => (
                        <td key={k}>{String(r[k] ?? "—")}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {data && !data.campaign_results.length && (
                <p className="settings-body muted">
                  Nenhuma campanha no período selecionado.
                </p>
              )}
            </div>
          </Panel>
          <div className="settings-grid">
            <Panel title="Mensagens por número">
              <div className="settings-body">
                {data?.by_number.map((r) => (
                  <p key={String(r.id)}>
                    {String(r.name)} <b>{String(r.messages)}</b>
                  </p>
                ))}
              </div>
            </Panel>
            <Panel title="Conversas por agente">
              <div className="settings-body">
                {data?.by_agent.map((r) => (
                  <p key={String(r.id)}>
                    {String(r.name)} <b>{String(r.conversations)}</b>
                  </p>
                ))}
              </div>
            </Panel>
          </div>
        </>
      )}
    </>
  );
}
