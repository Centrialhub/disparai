import { Link } from "react-router-dom";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  ArrowRight,
  Send,
  MessagesSquare,
  Users,
  Radio,
  Plus,
  CalendarDays,
  FileCheck2,
  Clock3,
  CheckCheck,
  Eye,
  TriangleAlert,
  LoaderCircle,
  RefreshCw,
  Activity,
  ShieldCheck,
  Bot,
  Layers3,
  CircleHelp,
  CircleCheck,
  Zap,
} from "lucide-react";
import { PageHead, Panel, Empty, Badge } from "../components/common";
import { Button } from "../components/ui/button";
import {
  loadDashboardOverview,
  type DashboardOverview,
} from "../lib/dashboard";
import { useRows } from "../lib/data";
import { date } from "../lib/utils";
const labels: Record<string, string> = {
  draft: "Rascunho",
  queued: "Na fila",
  scheduled: "Agendada",
  running: "Em execução",
  paused: "Pausada",
  completed: "Processamento concluído",
  cancelled: "Cancelada",
};
export function Dashboard({ org }: { org: string | null }) {
  const [state, setState] = useState<{
    org: string | null;
    data: DashboardOverview | null;
    error: string;
    loading: boolean;
  }>({ org: null, data: null, error: "", loading: false });
  const request = useRef(0);
  const load = useCallback(async () => {
    const current = ++request.current;
    if (!org) {
      setState({ org: null, data: null, error: "", loading: false });
      return;
    }
    setState((s) => ({
      org,
      data: s.org === org ? s.data : null,
      error: "",
      loading: true,
    }));
    try {
      const data = await loadDashboardOverview(org);
      if (current === request.current)
        setState({ org, data, error: "", loading: false });
    } catch {
      if (current === request.current)
        setState({
          org,
          data: null,
          error: "Não foi possível atualizar os indicadores. Tente novamente.",
          loading: false,
        });
    }
  }, [org]);
  const invalidate = useCallback(() => {
    request.current++;
  }, []);
  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 30000);
    return () => {
      clearInterval(timer);
      invalidate();
    };
  }, [load, invalidate]);
  const data = state.org === org ? state.data : null;
  const { rows: connections } = useRows("connections", org),
    { rows: templates } = useRows("templates", org);
  const n = (map: Record<string, number> | undefined, ...keys: string[]) =>
    keys.reduce((sum, key) => sum + (map?.[key] ?? 0), 0);
  const number = (v: number | undefined) =>
    data ? (v ?? 0).toLocaleString("pt-BR") : "—";
  const active = n(data?.campaigns, "queued", "scheduled", "running");
  const delivered = n(data?.recipients, "delivered", "read", "responded");
  const attempted = n(
    data?.recipients,
    "sent",
    "delivered",
    "read",
    "responded",
    "failed",
  );
  const rate = attempted ? Math.round((delivered / attempted) * 100) : 0;
  const failed = n(data?.recipients, "failed"),
    uncertain = n(data?.queue, "uncertain");
  const setup = [
    {
      title: "Número oficial",
      to: "/numeros",
      icon: Radio,
      done: connections.some((c) => c.status === "open"),
    },
    {
      title: "Base de contatos",
      to: "/contatos",
      icon: Users,
      done: (data?.totals.contacts ?? 0) > 0,
    },
    {
      title: "Template aprovado",
      to: "/templates",
      icon: FileCheck2,
      done: templates.some((t) => t.status === "APPROVED"),
    },
  ];
  const diagnostics = [
    {
      label: "Na fila",
      value: n(data?.queue, "pending"),
      note: "Aguardando processamento",
      icon: Clock3,
      tone: "amber",
      to: "/campanhas",
    },
    {
      label: "Em processamento",
      value: n(data?.queue, "leased"),
      note: "Reservadas pelo processador",
      icon: LoaderCircle,
      tone: "cyan",
      to: "/campanhas",
    },
    {
      label: "Enviadas",
      value: n(data?.recipients, "sent"),
      note: "Aguardando confirmar entrega",
      icon: Send,
      tone: "blue",
      to: "/campanhas",
    },
    {
      label: "Lidas",
      value: n(data?.recipients, "read"),
      note: "Leitura confirmada pela Meta",
      icon: Eye,
      tone: "violet",
      to: "/relatorios",
    },
    {
      label: "Falhas",
      value: failed,
      note: "Destinatários com falha",
      icon: TriangleAlert,
      tone: "rose",
      to: "/campanhas",
    },
    {
      label: "Envios incertos",
      value: uncertain,
      note: "Conferência antes de repetir",
      icon: CircleHelp,
      tone: "orange",
      to: "/campanhas",
    },
  ];
  return (
    <div className="operations-dashboard">
      <PageHead
        eyebrow="CENTRAL DE OPERAÇÕES"
        title="Seu próximo grande resultado começa aqui."
        description="Uma visão clara de cada disparo, de cada entrega e de cada conversa."
        action={
          <Button asChild>
            <Link to="/campanhas/nova">
              <Plus size={18} />
              Nova campanha
            </Link>
          </Button>
        }
      />
      <div className="dashboard-toolbar operation-toolbar">
        <div className="live-label">
          <span />
          {data
            ? `Atualizado às ${new Date(data.updated_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`
            : "Visão do seu espaço de trabalho"}
          <small>Atualização a cada 30 s</small>
        </div>
        <div className="actions">
          <span className="date-chip">
            <CalendarDays size={16} />
            Todo o período
          </span>
          <Button
            variant="outline"
            disabled={!org || state.loading}
            onClick={() => void load()}
            aria-label="Atualizar visão geral"
          >
            <RefreshCw
              size={16}
              className={state.loading ? "metric-spin" : ""}
            />
            Atualizar
          </Button>
        </div>
      </div>
      {state.org === org && state.error && (
        <p className="notice error" role="alert">
          {state.error}
        </p>
      )}
      {!org && (
        <p className="dashboard-data-note">
          <ShieldCheck size={16} />
          Selecione uma empresa para acompanhar os dados reais da sua operação.
        </p>
      )}
      <section
        className="dispatch-highlights"
        aria-label="Destaques dos disparos"
      >
        <article className="dispatch-hero depth-card">
          <div className="dispatch-hero-grid" aria-hidden="true" />
          <div className="highlight-top">
            <span className="operation-kicker">
              <Zap size={15} />
              OPERAÇÃO EM MOVIMENTO
            </span>
            <span className="hero-icon">
              <Send size={25} />
            </span>
          </div>
          <p className="highlight-label">Campanhas em operação</p>
          <strong className="highlight-number">{number(active)}</strong>
          <p className="highlight-description">
            Da programação à execução, acompanhe o próximo passo.
          </p>
          <div className="hero-mini-stats">
            <div>
              <span className="hero-state-dot" />
              Em execução<b>{number(n(data?.campaigns, "running"))}</b>
            </div>
            <div>
              Na fila<b>{number(n(data?.campaigns, "queued"))}</b>
            </div>
            <div>
              Agendadas<b>{number(n(data?.campaigns, "scheduled"))}</b>
            </div>
          </div>
          <Link to="/campanhas" className="hero-link">
            Acompanhar campanhas
            <ArrowUpRight size={18} />
          </Link>
        </article>
        <article className="delivery-highlight depth-card">
          <div className="highlight-top">
            <span className="metric-icon tone-emerald">
              <CheckCheck size={22} />
            </span>
            <span className="card-overline">CONFIRMADO PELA META</span>
          </div>
          <p className="highlight-label">Entregas confirmadas</p>
          <div className="delivery-stat">
            <strong className="highlight-number">{number(delivered)}</strong>
            <div
              className="delivery-ring"
              style={{
                background: `conic-gradient(var(--green) ${data ? rate : 0}%, var(--border) 0)`,
              }}
            >
              <span>{data && attempted ? `${rate}%` : "—"}</span>
            </div>
          </div>
          <p className="highlight-description">
            {data && attempted
              ? `${rate}% dos destinatários processados com entrega confirmada.`
              : "As confirmações de entrega aparecerão aqui."}
          </p>
          <div className="highlight-footer">
            <Eye size={16} />
            {number(n(data?.recipients, "read"))} lidas
            <Link to="/relatorios" aria-label="Ver relatório de entregas">
              <ArrowUpRight size={19} />
            </Link>
          </div>
        </article>
        <article
          className={`attention-highlight depth-card ${data && (failed || uncertain) ? "needs-attention" : ""}`}
        >
          <div className="highlight-top">
            <span className="metric-icon tone-rose">
              <TriangleAlert size={22} />
            </span>
            <span className="card-overline">DIAGNÓSTICO</span>
          </div>
          <p className="highlight-label">Falhas nos disparos</p>
          <strong className="highlight-number">{number(failed)}</strong>
          <p className="highlight-description">
            {!data
              ? "Conecte seus dados para consultar as ocorrências."
              : failed
                ? "Revise os retornos antes de autorizar outra tentativa."
                : "Nenhuma falha registrada nos destinatários."}
          </p>
          <div className="attention-detail">
            <CircleHelp size={16} />
            <span>{number(uncertain)} envios com resultado incerto</span>
          </div>
          <Link className="diagnostic-link" to="/campanhas">
            Conferir campanhas
            <ArrowUpRight size={17} />
          </Link>
        </article>
      </section>
      <div className="dashboard-section-heading">
        <div>
          <span className="section-eyebrow">DO ENVIO AO RETORNO</span>
          <h2>O pulso dos seus disparos</h2>
        </div>
        <span>Estados de campanhas · todo o período</span>
      </div>
      <section className="diagnostic-grid" aria-label="Estados dos disparos">
        {diagnostics.map((d) => (
          <Link
            to={d.to}
            className={`diagnostic-card depth-card tone-${d.tone}`}
            key={d.label}
          >
            <div className="diagnostic-top">
              <span className="metric-icon">
                <d.icon size={20} />
              </span>
              <ArrowUpRight size={16} />
            </div>
            <strong>{number(d.value)}</strong>
            <h3>{d.label}</h3>
            <p>{d.note}</p>
          </Link>
        ))}
      </section>
      <div className="dashboard-section-heading">
        <div>
          <span className="section-eyebrow">CONTROLE DA OPERAÇÃO</span>
          <h2>Campanhas e atendimento, lado a lado</h2>
        </div>
        <Link className="text-link" to="/relatorios">
          Abrir relatórios
          <ArrowUpRight size={16} />
        </Link>
      </div>
      <div className="operation-columns">
        <Panel
          title="Últimas campanhas"
          action={
            <Link className="text-link" to="/campanhas">
              Ver todas
              <ArrowUpRight size={16} />
            </Link>
          }
        >
          {data?.recent.length ? (
            <div className="operation-campaign-list">
              {data.recent.map((c) => (
                <Link
                  to={`/contatos?view=campaigns&audience=${c.id}`}
                  key={c.id}
                  className="operation-campaign"
                >
                  <div
                    className={`campaign-orb ${["queued", "running", "scheduled"].includes(c.status) ? "is-operating" : ""}`}
                  >
                    <Send size={20} />
                  </div>
                  <div className="operation-campaign-body">
                    <div>
                      <h3>{c.name}</h3>
                      <Badge
                        tone={
                          c.status === "running"
                            ? "green"
                            : c.status === "paused"
                              ? "red"
                              : "neutral"
                        }
                      >
                        {labels[c.status] ?? c.status}
                      </Badge>
                    </div>
                    <p>
                      {c.total.toLocaleString("pt-BR")} destinatários ·{" "}
                      {date(c.created_at)}
                    </p>
                    <div
                      className="campaign-delivery-bar"
                      aria-label={`${c.delivered} entregas confirmadas de ${c.total} destinatários`}
                    >
                      <span
                        style={{
                          width: `${c.total ? (c.delivered / c.total) * 100 : 0}%`,
                        }}
                      />
                    </div>
                    <div className="campaign-delivery-caption">
                      <span>
                        <CheckCheck size={13} />
                        {c.delivered} entregas confirmadas
                      </span>
                      <span className={c.failed ? "has-failure" : ""}>
                        {c.failed} falhas
                      </span>
                    </div>
                  </div>
                  <ArrowUpRight className="campaign-open-arrow" size={18} />
                </Link>
              ))}
            </div>
          ) : (
            <Empty
              title="A primeira de muitas campanhas"
              description={
                data
                  ? "Suas campanhas e resultados vão aparecer aqui."
                  : "Os dados da sua empresa aparecerão aqui quando estiverem disponíveis."
              }
              icon={<Send size={25} />}
              action={
                <Link to="/campanhas/nova" className="text-link">
                  Criar primeira campanha
                  <ArrowRight size={16} />
                </Link>
              }
            />
          )}
          <p className="campaign-status-note">
            <CircleHelp size={15} />
            Processamento concluído não significa que todas as mensagens foram
            entregues.
          </p>
        </Panel>
        <aside className="operation-aside">
          <Panel
            title="Atendimento em foco"
            action={<MessagesSquare size={19} />}
          >
            <div className="service-spotlight">
              <span className="metric-icon tone-violet">
                <MessagesSquare size={24} />
              </span>
              <div>
                <strong>{number(data?.totals.conversations)}</strong>
                <span>conversas registradas</span>
              </div>
            </div>
            <div className="service-split">
              <Link to="/conversas">
                <Users size={19} />
                <b>{number(n(data?.service, "human"))}</b>
                <span>Com atendimento humano</span>
              </Link>
              <Link to="/agentes">
                <Bot size={19} />
                <b>{number(n(data?.service, "ai"))}</b>
                <span>Sob controle da IA</span>
              </Link>
            </div>
          </Panel>
          <Panel
            title="Conexões da operação"
            action={
              <Link
                to="/numeros"
                className="text-link"
                aria-label="Ver meus números"
              >
                <ArrowUpRight size={18} />
              </Link>
            }
          >
            <div className="connection-overview">
              <Radio size={21} />
              <strong>
                {number(data?.connections.open)}
                <small> / {number(data?.connections.total)}</small>
              </strong>
              <span>números com conexão verificada</span>
            </div>
            <div className="operation-setup">
              {setup.map((s) => (
                <Link key={s.title} to={s.to}>
                  <span
                    className={
                      data && s.done ? "setup-ready" : "setup-awaiting"
                    }
                  >
                    {data && s.done ? (
                      <CircleCheck size={18} />
                    ) : (
                      <s.icon size={18} />
                    )}
                  </span>
                  {s.title}
                  <span>
                    {!data ? "Consultar" : s.done ? "Pronto" : "Configurar"}
                  </span>
                  <ArrowRight size={14} />
                </Link>
              ))}
            </div>
          </Panel>
        </aside>
      </div>
      <div className="stats-grid operation-base-stats">
        {[
          { label: "Campanhas criadas", key: "campaigns", icon: Layers3 },
          {
            label: "Mensagens registradas",
            key: "messages",
            icon: MessagesSquare,
          },
          { label: "Contatos na base", key: "contacts", icon: Users },
          {
            label: "Conversas registradas",
            key: "conversations",
            icon: Activity,
          },
        ].map((s) => (
          <div className="stat-card" key={s.key}>
            <div className="stat-label">
              {s.label}
              <s.icon size={20} />
            </div>
            <strong>{number(data?.totals[s.key])}</strong>
            <span className="stat-note">
              {data ? "Total real da empresa" : "Aguardando conexão de dados"}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
