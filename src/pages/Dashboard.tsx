import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  ArrowRight,
  Send,
  MessagesSquare,
  Users,
  Bot,
  Check,
  Radio,
  ShieldCheck,
  Plus,
  CalendarDays,
  Info,
  FileCheck2,
  PlugZap,
} from "lucide-react";
import { PageHead, Panel, Empty, Badge } from "../components/common";
import { Button } from "../components/ui/button";
import { useEffect, useState } from "react";
import { supabase, configured } from "../lib/supabase";
import { useRows } from "../lib/data";
import { date } from "../lib/utils";
export function Dashboard({ org }: { org: string | null }) {
  const [counts, setCounts] = useState<(number | null)[]>([
    null,
    null,
    null,
    null,
  ]);
  const [statsError, setStatsError] = useState(false);
  const { rows: campaigns } = useRows("campaigns", org);
  const { rows: connections } = useRows("connections", org);
  const { rows: templates } = useRows("templates", org);
  useEffect(() => {
    let alive = true;
    async function load() {
      if (!supabase || !org) return;
      const queries = [
        "campaigns",
        "messages",
        "contacts",
        "conversations",
      ].map((t) =>
        supabase!
          .from(t)
          .select("id", { count: "exact", head: true })
          .eq("organization_id", org),
      );
      const results = await Promise.all(queries);
      if (alive) {
        setStatsError(results.some((r) => !!r.error));
        setCounts(results.map((r) => (r.error ? null : r.count)));
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [org]);
  const setup = [
    {
      title: "Conecte seu número oficial",
      text: "Integre sua conta WhatsApp Business.",
      to: "/numeros",
      icon: Radio,
      done: connections.length > 0,
    },
    {
      title: "Importe seus contatos",
      text: "Organize sua audiência com consentimento.",
      to: "/contatos",
      icon: Users,
      done: (counts[2] ?? 0) > 0,
    },
    {
      title: "Prepare seu primeiro template",
      text: "Use mensagens aprovadas pela Meta.",
      to: "/templates",
      icon: FileCheck2,
      done: templates.some((t) => t.status === "APPROVED"),
    },
  ];
  return (
    <>
      <PageHead
        eyebrow="VISÃO GERAL"
        title="Seu próximo grande resultado começa aqui."
        description="Acompanhe suas conversas e transforme conexões em oportunidades."
        action={
          <Button asChild>
            <Link to="/campanhas/nova">
              <Plus size={17} /> Nova campanha
            </Link>
          </Button>
        }
      />
      <div className="dashboard-toolbar">
        <div className="live-label">
          <span />
          Visão do seu espaço de trabalho
        </div>
        <span className="date-chip">
          <CalendarDays size={15} /> Todo o período
        </span>
      </div>
      <div className="stats-grid">
        {[
          {
            label: "Campanhas criadas",
            icon: Send,
            note: "Campanhas da sua empresa",
          },
          {
            label: "Mensagens registradas",
            icon: MessagesSquare,
            note: "Histórico consolidado",
          },
          {
            label: "Contatos na base",
            icon: Users,
            note: "Sua audiência organizada",
          },
          {
            label: "Conversas registradas",
            icon: Bot,
            note: "Atendimento centralizado",
          },
        ].map((s, i) => (
          <div className="stat-card" key={s.label}>
            <div className="stat-label">
              {s.label}
              <s.icon size={18} />
            </div>
            <strong>
              {counts[i] === null ? "—" : counts[i]?.toLocaleString("pt-BR")}
            </strong>
            <span className="stat-note">
              {counts[i] === null ? "Aguardando conexão de dados" : s.note}
            </span>
          </div>
        ))}
      </div>
      {statsError && (
        <div className="notice error">
          Não foi possível carregar os indicadores. Atualize a página ou
          verifique suas permissões.
        </div>
      )}
      <div className="dashboard-columns">
        <div className="dashboard-main">
          <div className="welcome-card">
            <div>
              <span className="pill">
                <SparkIcon /> O COMEÇO DE BOAS CONVERSAS
              </span>
              <h2>
                Mais conexão.
                <br />
                Mais possibilidades.
              </h2>
              <p>
                Leve a mensagem certa para as pessoas certas.
                <br />
                Crie sua primeira campanha oficial de WhatsApp.
              </p>
              <Button asChild>
                <Link to="/campanhas/nova">
                  Criar minha campanha <ArrowRight size={16} />
                </Link>
              </Button>
              <div className="welcome-note">
                <ShieldCheck size={14} /> Comunicação oficial. Relacionamentos
                reais.
              </div>
            </div>
            <div className="message-art" aria-hidden="true">
              <div className="orbit orbit-1" />
              <div className="orbit orbit-2" />
              <div className="float-bubble bubble-a">
                <div className="tiny-avatar">D</div>
                <div>
                  <b>Sua empresa mais perto.</b>
                  <span>Uma conversa de cada vez.</span>
                </div>
                <span className="double-check">✓✓</span>
              </div>
              <div className="art-icon">
                <MessagesSquare size={45} />
              </div>
              <div className="float-bubble bubble-b">
                <span className="green-dot" /> Novas possibilidades{" "}
                <ArrowUpRight size={15} />
              </div>
            </div>
          </div>
          <Panel
            title="Suas campanhas"
            action={
              <Link className="text-link" to="/campanhas">
                Ver todas <ArrowUpRight size={15} />
              </Link>
            }
          >
            {campaigns.length ? (
              <div className="table-scroll">
                <table>
                  <thead>
                    <tr>
                      <th>Campanha</th>
                      <th>Status</th>
                      <th>Criada em</th>
                    </tr>
                  </thead>
                  <tbody>
                    {campaigns.slice(0, 5).map((c) => (
                      <tr key={c.id}>
                        <td>{String(c.name)}</td>
                        <td>
                          <Badge>
                            {String(c.status) === "draft"
                              ? "Rascunho"
                              : String(c.status)}
                          </Badge>
                        </td>
                        <td>{date(c.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty
                title="A primeira de muitas campanhas"
                description="Suas campanhas e resultados vão aparecer aqui. Comece preparando sua primeira mensagem."
                icon={<Send size={23} />}
                action={
                  <Link to="/campanhas/nova" className="text-link">
                    Criar primeira campanha <ArrowRight size={15} />
                  </Link>
                }
              />
            )}
          </Panel>
          <div className="trust-strip">
            <ShieldCheck size={20} />
            <div>
              <b>Relacionamentos que respeitam as pessoas</b>
              <p>
                Consentimento, privacidade e comunicação pelas APIs oficiais do
                WhatsApp.
              </p>
            </div>
            <span>LGPD</span>
          </div>
        </div>
        <aside className="dashboard-aside">
          <Panel
            title="Vamos colocar tudo no ar"
            action={
              <span className="step-count">
                {setup.filter((s) => s.done).length}/3
              </span>
            }
          >
            <p className="panel-description">
              Três passos para a sua primeira campanha.
            </p>
            <div className="progress-track">
              <span
                style={{
                  width: `${(setup.filter((s) => s.done).length / 3) * 100}%`,
                }}
              />
            </div>
            <div className="setup-list">
              {setup.map((s, i) => (
                <Link to={s.to} key={s.title}>
                  <span className={"setup-number " + (s.done ? "done" : "")}>
                    {s.done ? <Check size={15} /> : i + 1}
                  </span>
                  <div>
                    <b>{s.title}</b>
                    <p>{s.text}</p>
                  </div>
                  <ArrowRight size={15} />
                </Link>
              ))}
            </div>
          </Panel>
          <Panel
            title="Seus números"
            action={
              <Link className="text-link" to="/numeros">
                <ArrowUpRight size={17} />
              </Link>
            }
          >
            {connections.length ? (
              <div className="number-list">
                {connections.map((n) => (
                  <div key={n.id}>
                    <Radio size={17} />
                    <div>
                      <b>{String(n.name)}</b>
                      <small>{String(n.phone ?? "Número não informado")}</small>
                    </div>
                    <Badge tone={n.status === "open" ? "green" : "neutral"}>
                      {n.status === "open"
                        ? n.provider === "meta"
                          ? "Credenciais verificadas"
                          : "Conectado"
                        : "Verificar"}
                    </Badge>
                  </div>
                ))}
              </div>
            ) : (
              <div className="number-empty">
                <span>
                  <PlugZap size={23} />
                </span>
                <b>Nenhum número conectado</b>
                <p>Conecte um número oficial para começar a conversar.</p>
                <Button variant="outline" asChild>
                  <Link to="/numeros">
                    <Plus size={15} /> Conectar número
                  </Link>
                </Button>
              </div>
            )}
          </Panel>
          <div className="help-card">
            <span>
              <Info size={19} />
            </span>
            <div>
              <h3>
                {configured
                  ? "Tudo começa com uma conversa"
                  : "Seu espaço está preparado"}
              </h3>
              <p>
                {configured
                  ? "Consulte o guia de configuração para preparar sua operação."
                  : "Conecte um novo Supabase para ativar autenticação e salvar seus dados."}
              </p>
              <Link to="/configuracoes" className="text-link">
                Ver configuração <ArrowUpRight size={14} />
              </Link>
            </div>
          </div>
        </aside>
      </div>
    </>
  );
}
function SparkIcon() {
  return <span>✦</span>;
}
