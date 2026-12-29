import { useEffect, useRef, useState } from "react";
import {
  MessagesSquare,
  Send,
  UserRound,
  Bot,
  CheckCheck,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import {
  PageHead,
  Empty,
  Field,
  SearchBox,
  Badge,
  Loading,
} from "../components/common";
import { Button } from "../components/ui/button";
import { useRows, notifyError, type Row } from "../lib/data";
import { callRpc, operations } from "../lib/operations";
import { supabase } from "../lib/supabase";
import { date } from "../lib/utils";
function messageText(m: Row) {
  const c = m.content as {
    text?: string | { body?: string };
    template_id?: string;
    button?: { text?: string };
  };
  return typeof c.text === "string"
    ? c.text
    : (c.text?.body ??
        c.button?.text ??
        (m.type === "template"
          ? "Template oficial enviado"
          : `Mensagem de ${String(m.type)}. Conteúdo disponível no provedor oficial.`));
}
export function Inbox({ org }: { org: string | null }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const {
    rows: conversations,
    loading,
    error,
    refresh,
  } = useRows("conversations", org);
  const { rows: contacts } = useRows("contacts", org);
  const { rows: connections } = useRows("connections", org);
  const { rows: agents } = useRows("ai_agents", org);
  const { rows: members } = useRows("organization_members", org);
  const { rows: notes, refresh: refreshNotes } = useRows(
    "conversation_notes",
    org,
  );
  const [selected, setSelected] = useState<string | null>(null),
    [filter, setFilter] = useState("all"),
    [search, setSearch] = useState(""),
    [connection, setConnection] = useState(""),
    [messages, setMessages] = useState<Row[]>([]),
    [messageError, setMessageError] = useState(""),
    [messageLoading, setMessageLoading] = useState(false),
    [text, setText] = useState(""),
    [note, setNote] = useState(""),
    [busy, setBusy] = useState(false),
    [enabled, setEnabled] = useState(false),
    [userId, setUserId] = useState("");
  const clientKey = useRef(crypto.randomUUID());
  const current = conversations.find((c) => c.id === selected);
  const contact = contacts.find((c) => c.id === current?.contact_id);
  useEffect(() => {
    let live = true;
    setEnabled(false);
    if (supabase)
      void supabase.auth.getUser().then(({ data }) => {
        if (live) setUserId(data.user?.id ?? "");
      });
    if (org)
      void operations("readiness", { organization_id: org })
        .then((r) => {
          if (live)
            setEnabled(
              r.human_replies_enabled === true || r.outbound_enabled === true,
            );
        })
        .catch(() => {});
    return () => {
      live = false;
    };
  }, [org]);
  useEffect(() => {
    let active = true;
    async function load() {
      if (!supabase || !org || !selected) {
        setMessages([]);
        return;
      }
      setMessageLoading(true);
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("organization_id", org)
        .eq("conversation_id", selected)
        .order("created_at", { ascending: false })
        .limit(200);
      if (active) {
        setMessages((data ?? []).reverse() as Row[]);
        setMessageError(error ? "Não foi possível carregar as mensagens." : "");
        setMessageLoading(false);
      }
    }
    setMessages([]);
    setText("");
    clientKey.current = crypto.randomUUID();
    void load();
    const db = supabase;
    const channel =
      org && selected && db
        ? db
            .channel("messages:" + selected)
            .on(
              "postgres_changes",
              {
                event: "*",
                schema: "public",
                table: "messages",
                filter: `conversation_id=eq.${selected}`,
              },
              () => void load(),
            )
            .subscribe()
        : null;
    const timer = setInterval(() => void load(), 15000);
    return () => {
      active = false;
      clearInterval(timer);
      if (db && channel) void db.removeChannel(channel);
    };
  }, [org, selected]);
  const filtered = conversations
    .filter(
      (c) =>
        (filter === "all" ||
          (filter === "unread" && Number(c.unread_count) > 0) ||
          (filter === "mine" && c.assigned_to === userId) ||
          c.control === filter) &&
        (!connection || c.connection_id === connection) &&
        `${contacts.find((x) => x.id === c.contact_id)?.name ?? ""} ${contacts.find((x) => x.id === c.contact_id)?.phone ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  async function control(desired: string) {
    if (!current) return;
    setBusy(true);
    try {
      await callRpc("take_conversation", {
        org,
        conversation: current.id,
        expected_version: current.control_version,
        desired,
      });
      toast.success(
        desired === "human"
          ? "Atendimento assumido. IA pausada."
          : desired === "ai"
            ? "Conversa devolvida à IA."
            : "Conversa encerrada.",
      );
      await refresh();
    } catch (e) {
      notifyError(e);
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  const withinWindow =
    !!current?.last_customer_message_at &&
    now - new Date(String(current.last_customer_message_at)).getTime() <
      86400000;
  return (
    <>
      <PageHead
        title="Conversas"
        description="Mensagens oficiais, histórico persistido e controle explícito entre humano e IA."
        action={
          <Button
            variant="outline"
            disabled={!org}
            onClick={() => void refresh()}
          >
            <RefreshCw size={16} />
            Atualizar
          </Button>
        }
      />
      {error && <p className="notice error">{error}</p>}
      {!enabled && (
        <p className="notice">
          Respostas manuais aguardam liberação no backend. Histórico,
          observações e controle de atendimento continuam disponíveis.
        </p>
      )}
      <div className="inbox-grid">
        <section className="panel inbox-list">
          <div className="settings-body">
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder="Buscar conversa"
            />
            <Field label="Situação">
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {[
                  ["all", "Todas"],
                  ["unread", "Não lidas"],
                  ["human", "Atendimento humano"],
                  ["ai", "Atendimento por IA"],
                  ["closed", "Encerradas"],
                  ["mine", "Minhas conversas"],
                ].map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Número">
              <select
                value={connection}
                onChange={(e) => setConnection(e.target.value)}
              >
                <option value="">Todos</option>
                {connections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {String(c.name)}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {loading ? (
            <Loading />
          ) : filtered.length ? (
            filtered.map((c) => (
              <button
                className={
                  "conversation-item " + (selected === c.id ? "active" : "")
                }
                key={c.id}
                onClick={() => setSelected(c.id)}
              >
                <b>
                  {String(
                    contacts.find((x) => x.id === c.contact_id)?.name ??
                      "Contato",
                  )}
                </b>
                <span>
                  {String(
                    contacts.find((x) => x.id === c.contact_id)?.phone ?? "",
                  )}
                </span>
                <Badge>
                  {c.control === "ai"
                    ? "IA"
                    : c.control === "closed"
                      ? "Encerrada"
                      : "Humano"}
                  {Number(c.unread_count) > 0
                    ? ` · ${c.unread_count} não lidas`
                    : ""}
                </Badge>
              </button>
            ))
          ) : (
            <Empty
              title="Nenhuma conversa"
              description="As conversas aparecem após o recebimento de mensagens pelo webhook oficial."
              icon={<MessagesSquare />}
            />
          )}
        </section>
        <section className="panel inbox-chat">
          {current ? (
            <>
              <div className="panel-head">
                <div>
                  <h2>{String(contact?.name ?? "Conversa")}</h2>
                  <small>{String(contact?.phone ?? "")}</small>
                </div>
                <Badge>
                  {current.control === "ai"
                    ? "IA ativa"
                    : current.control === "human"
                      ? "Controle humano"
                      : "Encerrada"}
                </Badge>
              </div>
              <div className="actions settings-body">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void control("human")}
                >
                  <UserRound size={14} />
                  Assumir / pausar IA
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy || !current.agent_id}
                  onClick={() => void control("ai")}
                >
                  <Bot size={14} />
                  Devolver à IA
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy || current.control === "closed"}
                  onClick={() => void control("closed")}
                >
                  Encerrar
                </Button>
              </div>
              <div className="message-history" aria-live="polite">
                {messageError && <p className="notice error">{messageError}</p>}
                {messageLoading && !messages.length ? (
                  <Loading />
                ) : (
                  messages.map((m) => (
                    <article
                      key={m.id}
                      className={
                        "chat-message " +
                        (m.direction === "outbound" ? "outbound" : "inbound")
                      }
                    >
                      <small>
                        {m.sender_type === "ai"
                          ? "Agente de IA"
                          : m.sender_type === "human"
                            ? "Atendente"
                            : m.sender_type === "system"
                              ? "Sistema"
                              : "Contato"}{" "}
                        · {date(m.created_at)}
                      </small>
                      <p>{messageText(m)}</p>
                      <small>
                        <CheckCheck size={12} /> {String(m.status)}
                      </small>
                    </article>
                  ))
                )}
              </div>
              <form
                className="chat-composer"
                onSubmit={async (e) => {
                  e.preventDefault();
                  setBusy(true);
                  try {
                    await callRpc("enqueue_reply", {
                      org,
                      conversation: current.id,
                      expected_version: current.control_version,
                      text_body: text,
                      dedupe: clientKey.current,
                    });
                    setText("");
                    clientKey.current = crypto.randomUUID();
                    toast.success(
                      "Resposta adicionada à fila oficial. Acompanhe o status na conversa.",
                    );
                    await refresh();
                  } catch (e) {
                    notifyError(e);
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                <Field label="Resposta ao cliente">
                  <textarea
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    rows={3}
                    maxLength={4096}
                    disabled={
                      !enabled || !withinWindow || current.control !== "human"
                    }
                  />
                </Field>
                {enabled && withinWindow && current.control === "human" && (
                  <p className="muted">
                    A fila de envio é verificada a cada minuto. O status da
                    mensagem será atualizado após o retorno da Meta.
                  </p>
                )}
                {current.control !== "human" && (
                  <p className="notice">
                    Clique em Assumir atendimento para pausar a IA e responder
                    manualmente.
                  </p>
                )}
                {!withinWindow && (
                  <p className="notice">
                    Janela de 24 horas encerrada. Inicie uma campanha com
                    template aprovado para retomar, quando permitido.
                  </p>
                )}
                <Button
                  type="submit"
                  disabled={
                    busy ||
                    !enabled ||
                    !withinWindow ||
                    current.control !== "human" ||
                    !text.trim()
                  }
                >
                  <Send size={16} />
                  Enviar resposta
                </Button>
              </form>
            </>
          ) : (
            <Empty
              title="Selecione uma conversa"
              description="O histórico e os dados do contato aparecem aqui."
            />
          )}
        </section>
        <aside className="panel inbox-profile">
          {current && (
            <div className="settings-body">
              <h2>Perfil do contato</h2>
              <p>
                <b>{String(contact?.name ?? "—")}</b>
              </p>
              <p>{String(contact?.phone ?? "—")}</p>
              <p>Origem: {String(contact?.source ?? "—")}</p>
              <p>
                Status comercial: {String(current.commercial_status ?? "new")}
              </p>
              <p>Campanha: {String(current.campaign_id ?? "Sem campanha")}</p>
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  setBusy(true);
                  try {
                    await callRpc("update_conversation", {
                      org,
                      conversation: current.id,
                      agent: String(form.get("agent")) || null,
                      responsible: String(form.get("responsible")) || null,
                      commercial: String(form.get("commercial")),
                    });
                    await refresh();
                    toast.success("Responsáveis atualizados. IA pausada.");
                  } catch (e) {
                    notifyError(e);
                  } finally {
                    setBusy(false);
                  }
                }}
                key={current.id + ":" + current.control_version}
              >
                <Field label="Agente vinculado">
                  <select
                    name="agent"
                    defaultValue={String(current.agent_id ?? "")}
                  >
                    <option value="">Nenhum</option>
                    {agents.map((a) => (
                      <option key={a.id} value={a.id}>
                        {String(a.name)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Atendente responsável">
                  <select
                    name="responsible"
                    defaultValue={String(current.assigned_to ?? "")}
                  >
                    <option value="">Não atribuído</option>
                    {members.map((m) => (
                      <option key={String(m.user_id)} value={String(m.user_id)}>
                        {String(m.user_id).slice(0, 8)} · {String(m.role)}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Status comercial">
                  <select
                    name="commercial"
                    defaultValue={String(current.commercial_status ?? "new")}
                  >
                    <option value="new">Novo</option>
                    <option value="qualified">Qualificado</option>
                    <option value="won">Ganho</option>
                    <option value="lost">Perdido</option>
                  </select>
                </Field>
                <Button disabled={busy} type="submit" variant="outline">
                  Salvar / transferir
                </Button>
              </form>
              <h3>Observações internas</h3>
              {notes
                .filter((n) => n.conversation_id === current.id)
                .map((n) => (
                  <p className="internal-note" key={n.id}>
                    {String(n.content)}
                    <small>{date(n.created_at)}</small>
                  </p>
                ))}
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    await callRpc("update_conversation", {
                      org,
                      conversation: current.id,
                      note,
                    });
                    setNote("");
                    await refreshNotes();
                  } catch (e) {
                    notifyError(e);
                  }
                }}
              >
                <Field label="Nova observação">
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    maxLength={5000}
                    required
                  />
                </Field>
                <Button disabled={!note.trim()} type="submit">
                  Salvar observação
                </Button>
              </form>
            </div>
          )}
        </aside>
      </div>
    </>
  );
}
