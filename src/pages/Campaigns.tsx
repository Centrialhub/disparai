import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Send,
  ArrowLeft,
  ArrowRight,
  Check,
  ShieldCheck,
  Clock,
  Pause,
  Play,
  Trash2,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import {
  Badge,
  Empty,
  Field,
  Loading,
  PageHead,
  SearchBox,
  statusLabel,
} from "../components/common";
import { useRows, notifyError } from "../lib/data";
import { date, downloadCsv } from "../lib/utils";
import { supabase } from "../lib/supabase";
export function Campaigns({ org }: { org: string | null }) {
  const { rows, loading, error, refresh } = useRows("campaigns", org);
  const [search, setSearch] = useState("");
  const filtered = rows.filter((r) =>
    String(r.name).toLowerCase().includes(search.toLowerCase()),
  );
  async function state(id: string, desired: string) {
    try {
      if (!supabase) return;
      const { error } = await supabase.rpc("set_campaign_state", {
        org,
        campaign: id,
        desired,
      });
      if (error) throw error;
      toast.success("Estado da campanha atualizado.");
      await refresh();
    } catch (e) {
      notifyError(e);
    }
  }
  return (
    <>
      <PageHead
        eyebrow="COMUNICAÇÃO OFICIAL"
        title="Campanhas"
        description="A mensagem certa, para quem quer ouvir. Gerencie suas campanhas de WhatsApp."
        action={
          <Button asChild>
            <Link to="/campanhas/nova">
              <Plus size={17} /> Nova campanha
            </Link>
          </Button>
        }
      />
      <section className="panel">
        <div className="table-toolbar">
          <div className="tabs-inline">
            <button className="active">
              Todas as campanhas <span>{org ? rows.length : "—"}</span>
            </button>
          </div>
          <div className="actions">
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder="Buscar campanha"
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Exportar campanhas carregadas"
              disabled={!filtered.length}
              onClick={() =>
                downloadCsv(
                  "campanhas.csv",
                  filtered.map((r) => ({
                    nome: r.name,
                    status: r.status,
                    agendamento: r.scheduled_at,
                    criacao: r.created_at,
                  })),
                )
              }
            >
              <Download size={17} />
            </Button>
          </div>
        </div>
        {error && <p className="notice error">{error}</p>}
        {loading ? (
          <Loading />
        ) : filtered.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Campanha</th>
                  <th>Status</th>
                  <th>Agendamento</th>
                  <th>Criação</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <b>{String(r.name)}</b>
                    </td>
                    <td>
                      <Badge
                        tone={r.status === "running" ? "green" : "neutral"}
                      >
                        {statusLabel[String(r.status)]}
                      </Badge>
                    </td>
                    <td>
                      {r.scheduled_at
                        ? date(String(r.scheduled_at))
                        : "Sem agendamento"}
                    </td>
                    <td>{date(r.created_at)}</td>
                    <td>
                      <div className="actions">
                        {["queued", "scheduled", "running"].includes(
                          String(r.status),
                        ) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Pausar"
                            onClick={() => void state(r.id, "paused")}
                          >
                            <Pause size={16} />
                          </Button>
                        )}
                        {r.status === "paused" && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Retomar fila"
                            onClick={() => void state(r.id, "queued")}
                          >
                            <Play size={16} />
                          </Button>
                        )}
                        {!["completed", "cancelled", "running"].includes(
                          String(r.status),
                        ) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Cancelar campanha"
                            onClick={() => {
                              if (
                                window.confirm(
                                  "Cancelar esta campanha e os envios pendentes?",
                                )
                              )
                                void state(r.id, "cancelled");
                            }}
                          >
                            <Trash2 size={16} />
                          </Button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Toda boa campanha começa com uma ideia"
            description="Escolha seus destinatários, prepare um template aprovado e revise cada detalhe antes de enviar."
            icon={<Send size={26} />}
            action={
              <Button asChild variant="outline">
                <Link to="/campanhas/nova">
                  <Plus size={16} /> Criar primeira campanha
                </Link>
              </Button>
            }
          />
        )}
      </section>
      <div className="notice mt">
        <ShieldCheck size={18} />
        <span>
          Nenhum disparo automático está habilitado nesta entrega. Campanhas são
          salvas como rascunho para revisão.
        </span>
      </div>
    </>
  );
}
export function CampaignWizard({ org }: { org: string | null }) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [connection, setConnection] = useState("");
  const [template, setTemplate] = useState("");
  const [scheduled, setScheduled] = useState("");
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const navigate = useNavigate();
  const { rows: contacts } = useRows("contacts", org);
  const { rows: consents } = useRows("contact_consents", org);
  const { rows: lists } = useRows("contact_lists", org);
  const { rows: listMembers } = useRows("contact_list_members", org);
  const { rows: optOuts } = useRows("opt_outs", org);
  const { rows: connections } = useRows("connections", org);
  const { rows: templates } = useRows("templates", org);
  const available = templates.filter(
    (t) => t.connection_id === connection && t.status === "APPROVED",
  );
  const current = available.find((t) => t.id === template);
  const components = (current?.components ?? []) as {
    type: string;
    text?: string;
  }[];
  const body =
    components.find((c) => c.type === "BODY")?.text ??
    "Seu template aprovado aparecerá aqui.";
  const placeholders = [
    ...new Set([...body.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1])),
  ];
  const preview = body.replace(
    /\{\{(\d+)\}\}/g,
    (_, n) => variables[n] || `{{${n}}}`,
  );
  const permitted = selected.filter(
    (id) =>
      consents.some((c) => c.contact_id === id && !c.revoked_at) &&
      !optOuts.some((o) => o.contact_id === id),
  );
  const nextAllowed =
    step === 0
      ? name.trim().length >= 3 && selected.length > 0
      : step === 1
        ? !!current && placeholders.every((k) => variables[k]?.trim())
        : true;
  async function save() {
    setBusy(true);
    try {
      if (!supabase || !org)
        throw new Error(
          "Conecte seu novo projeto Supabase para salvar a campanha.",
        );
      if (scheduled && new Date(scheduled) <= new Date())
        throw new Error("O agendamento deve ser futuro.");
      const { error } = await supabase.rpc("save_campaign", {
        org,
        campaign_name: name,
        connection,
        template,
        contacts: selected,
        variables_data: variables,
        scheduled: scheduled ? new Date(scheduled).toISOString() : null,
      });
      if (error) throw error;
      setSaved(true);
      setStep(4);
      toast.success("Rascunho salvo. Nenhuma mensagem foi enviada.");
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Link to="/campanhas" className="back-link">
        <ArrowLeft size={15} /> Voltar para campanhas
      </Link>
      <PageHead
        eyebrow="ASSISTENTE DE CAMPANHAS"
        title="Uma nova conversa começa aqui"
        description="Prepare sua campanha oficial com clareza e controle em cada etapa."
      />
      <div className="wizard-steps">
        {["Destinatários", "Mensagem", "Revisão", "Envio", "Resultados"].map(
          (s, i) => (
            <div
              key={s}
              className={i === step ? "current" : i < step ? "complete" : ""}
            >
              <span>{i < step ? <Check size={16} /> : i + 1}</span>
              {s}
            </div>
          ),
        )}
      </div>
      <div className="wizard-layout">
        <section className="panel wizard-form">
          {step === 0 && (
            <>
              <h2>Quem você quer alcançar?</h2>
              <p className="muted">
                Selecione contatos da sua base. A autorização é verificada antes
                de qualquer envio.
              </p>
              <Field label="Nome da campanha">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Dê um nome à sua campanha"
                  maxLength={120}
                />
              </Field>
              <Field label="Adicionar contatos de uma lista">
                <select
                  defaultValue=""
                  onChange={(e) => {
                    const ids = listMembers
                      .filter((m) => m.list_id === e.target.value)
                      .map((m) => String(m.contact_id));
                    setSelected([...new Set([...selected, ...ids])]);
                  }}
                >
                  <option value="">Selecione uma lista</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {String(l.name)}
                    </option>
                  ))}
                </select>
              </Field>
              <div className="panel-head">
                <h3>Contatos salvos</h3>
                <Link to="/contatos" className="text-link">
                  Cadastrar ou importar <ArrowRight size={14} />
                </Link>
              </div>
              {contacts.length ? (
                <div className="recipient-list">
                  {contacts.map((c) => (
                    <label key={c.id}>
                      <input
                        type="checkbox"
                        checked={selected.includes(c.id)}
                        onChange={(e) =>
                          setSelected(
                            e.target.checked
                              ? [...selected, c.id]
                              : selected.filter((id) => id !== c.id),
                          )
                        }
                      />
                      <span>
                        <b>{String(c.name)}</b>
                        <small>{String(c.phone)}</small>
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <Empty
                  title="Sua base ainda está vazia"
                  description="Adicione ou importe contatos na área de Contatos."
                />
              )}
              <div className="import-counts">
                <Badge>{selected.length} selecionados</Badge>
                <Badge tone="green">{permitted.length} autorizados</Badge>
                <Badge tone="red">
                  {selected.length - permitted.length} sem autorização
                </Badge>
              </div>
            </>
          )}
          {step === 1 && (
            <>
              <h2>O que vamos conversar?</h2>
              <p className="muted">
                A primeira mensagem deve utilizar um template aprovado pela
                Meta.
              </p>
              <Field label="Número oficial">
                <select
                  value={connection}
                  onChange={(e) => {
                    setConnection(e.target.value);
                    setTemplate("");
                  }}
                >
                  <option value="">Selecione um número</option>
                  {connections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {String(c.name)} · {String(c.phone ?? "")}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Template aprovado">
                <select
                  value={template}
                  onChange={(e) => {
                    setTemplate(e.target.value);
                    setVariables({});
                  }}
                >
                  <option value="">Selecione um template</option>
                  {available.map((t) => (
                    <option key={t.id} value={t.id}>
                      {String(t.name)} · {String(t.language)}
                    </option>
                  ))}
                </select>
              </Field>
              {!available.length && (
                <p className="notice">
                  Sincronize um template aprovado na área de Templates.
                </p>
              )}
              {placeholders.map((k) => (
                <Field key={k} label={`Variável {{${k}}}`}>
                  <input
                    value={variables[k] ?? ""}
                    onChange={(e) =>
                      setVariables({ ...variables, [k]: e.target.value })
                    }
                    required
                  />
                </Field>
              ))}
              <p className="notice">
                Vínculo com agentes de IA será habilitado na Fase 3.
              </p>
            </>
          )}
          {step === 2 && (
            <>
              <h2>Tudo certo para continuar?</h2>
              <p className="muted">
                Confira os detalhes. Nenhum envio será realizado ao salvar.
              </p>
              <dl className="review-list">
                <div>
                  <dt>Campanha</dt>
                  <dd>{name}</dd>
                </div>
                <div>
                  <dt>Destinatários selecionados</dt>
                  <dd>{selected.length}</dd>
                </div>
                <div>
                  <dt>Com consentimento ativo</dt>
                  <dd>{permitted.length}</dd>
                </div>
                <div>
                  <dt>Template</dt>
                  <dd>{String(current?.name ?? "—")}</dd>
                </div>
                <div>
                  <dt>Estimativa de custo</dt>
                  <dd>Indisponível · tarifas não configuradas</dd>
                </div>
                <div>
                  <dt>Agente de IA</dt>
                  <dd>Sem agente vinculado</dd>
                </div>
              </dl>
              <p className="notice">
                Envio de teste requer número autorizado e integração validada.
                Não está habilitado nesta etapa.
              </p>
            </>
          )}
          {step === 3 && (
            <>
              <h2>Planeje o próximo passo</h2>
              <p className="muted">
                Salve um rascunho para revisão. O processamento e os webhooks
                serão habilitados na Fase 2.
              </p>
              <Field label="Agendamento desejado (opcional)">
                <input
                  type="datetime-local"
                  value={scheduled}
                  onChange={(e) => setScheduled(e.target.value)}
                />
              </Field>
              <div className="notice">
                <Clock size={18} />
                <span>
                  O agendamento fica registrado no rascunho e não inicia
                  disparos.
                </span>
              </div>
              <Button disabled={busy || !org} onClick={() => void save()}>
                {busy ? "Salvando..." : "Salvar campanha como rascunho"}
              </Button>
            </>
          )}
          {step === 4 && (
            <Empty
              title={
                saved ? "Rascunho salvo com sucesso" : "Nenhum envio realizado"
              }
              description="Os indicadores serão atualizados por webhooks reais após a ativação do processamento. Nenhuma mensagem foi enviada."
              icon={<Check size={28} />}
              action={
                <Button onClick={() => navigate("/campanhas")}>
                  Ver campanhas
                </Button>
              }
            />
          )}
          <div className="wizard-footer">
            {step > 0 && step < 4 ? (
              <Button variant="outline" onClick={() => setStep(step - 1)}>
                <ArrowLeft size={16} /> Voltar
              </Button>
            ) : (
              <span />
            )}
            {step < 3 && (
              <Button disabled={!nextAllowed} onClick={() => setStep(step + 1)}>
                Continuar <ArrowRight size={16} />
              </Button>
            )}
          </div>
        </section>
        <aside>
          <div className="preview-label">PRÉ-VISUALIZAÇÃO DA MENSAGEM</div>
          <div className="phone-preview">
            <div className="phone-header">
              <span className="avatar small">D</span>
              <div>
                <b>
                  {String(
                    connections.find((c) => c.id === connection)
                      ?.business_name ?? "Sua empresa",
                  )}
                </b>
                <small>Conta comercial</small>
              </div>
              <ShieldCheck size={17} />
            </div>
            <div className="phone-body">
              <div className="chat-date">Pré-visualização</div>
              <div className="whatsapp-bubble">
                {components.find((c) => c.type === "HEADER")?.text && (
                  <strong>
                    {components.find((c) => c.type === "HEADER")?.text}
                  </strong>
                )}
                <p>{preview}</p>
                <small>
                  {components.find((c) => c.type === "FOOTER")?.text}
                </small>
                <span>
                  Agora <span>✓✓</span>
                </span>
              </div>
            </div>
            <div className="phone-footer">
              Mensagem oficial · WhatsApp Business
            </div>
          </div>
          <p className="preview-hint">
            A aparência pode variar conforme o dispositivo do destinatário.
          </p>
        </aside>
      </div>
    </>
  );
}
