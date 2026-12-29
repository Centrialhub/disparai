import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  MessagesSquare,
  Send,
  UserRound,
  Bot,
  CheckCheck,
  Check,
  RefreshCw,
  ArrowLeft,
  Info,
  SlidersHorizontal,
  Smile,
  Paperclip,
  Mic,
  X,
  Reply,
  Copy,
  ChevronDown,
  Clock3,
  ShieldCheck,
  FileText,
  MoreVertical,
  LoaderCircle,
  AlertCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Empty, Field, SearchBox, Loading } from "../components/common";
import { Button } from "../components/ui/button";
import { useRows, notifyError, type Row } from "../lib/data";
import { callRpc, operations } from "../lib/operations";
import { supabase } from "../lib/supabase";
import {
  CHAT_ACCEPT,
  attachmentKind,
  chatText,
  chatTime,
  chatStatus,
  uploadChatAttachment,
  type ChatAttachment,
} from "../lib/chat";
import { EmojiPicker } from "../components/chat/EmojiPicker";
import { VoiceRecorder } from "../components/chat/VoiceRecorder";
import { ChatMedia } from "../components/chat/ChatMedia";
import { TemplateMessage } from "../components/chat/TemplateMessage";
import { historicalTemplate, conversationHasReply } from "../lib/chat-template";
import { ConversationDetails } from "../components/chat/ConversationDetails";
const reactionOptions = ["👍", "❤️", "😂", "😮", "😢", "🙏"];
function ChatText({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s<>]+)/g).map((part, index) =>
        /^https?:\/\//.test(part) ? (
          <a key={index} href={part} target="_blank" rel="noreferrer">
            {part}
          </a>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}
export function Inbox({ org }: { org: string | null }) {
  const {
    rows: conversations,
    loading,
    error,
    refresh,
  } = useRows("conversations", org);
  const { rows: contacts } = useRows("contacts", org),
    { rows: connections } = useRows("connections", org),
    { rows: agents } = useRows("ai_agents", org),
    { rows: members } = useRows("organization_members", org),
    { rows: notes, refresh: refreshNotes } = useRows("conversation_notes", org);
  const {
      rows: templates,
      loading: templatesLoading,
      refresh: refreshTemplates,
    } = useRows("templates", org),
    {
      rows: campaigns,
      loading: campaignsLoading,
      refresh: refreshCampaigns,
    } = useRows("campaigns", org);
  const [view, setView] = useState<{
    org: string | null;
    mode: "replied" | "all";
  }>({ org: null, mode: "replied" });
  const viewMode = view.org === org ? view.mode : "replied";
  useEffect(() => {
    let mode: "replied" | "all" = "replied";
    try {
      if (org && localStorage.getItem(`disparai:inbox-view:${org}`) === "all")
        mode = "all";
    } catch {
      /* Preference storage is optional. */
    }
    setView({ org, mode });
  }, [org]);
  function chooseView(mode: "replied" | "all") {
    setView({ org, mode });
    try {
      if (org) localStorage.setItem(`disparai:inbox-view:${org}`, mode);
    } catch {
      /* Preference storage is optional. */
    }
  }
  function messageText(message: Row) {
    if (message.type !== "template") return chatText(message);
    const t = historicalTemplate(message, templates, campaigns);
    return (
      t.sections.map((s) => s.text).join("\n\n") ||
      "Conteúdo da campanha indisponível no histórico"
    );
  }
  const [params, setParams] = useSearchParams();
  const selected = params.get("conversa");
  const [filter, setFilter] = useState("all"),
    [search, setSearch] = useState(""),
    [connection, setConnection] = useState(""),
    [filtersOpen, setFiltersOpen] = useState(false),
    [profileOpen, setProfileOpen] = useState(false),
    [actionsOpen, setActionsOpen] = useState(false);
  const [rawMessages, setMessages] = useState<Row[]>([]),
    [messageError, setMessageError] = useState(""),
    [messageLoading, setMessageLoading] = useState(false),
    [limit, setLimit] = useState(50),
    [revision, setRevision] = useState(0),
    [busy, setBusy] = useState(false),
    [enabled, setEnabled] = useState(false),
    [userId, setUserId] = useState("");
  const [rawCaps, setCaps] = useState({
      media: false,
      replies: false,
      reactions: false,
    }),
    [capsLoading, setCapsLoading] = useState(true),
    [emojiOpen, setEmojiOpen] = useState(false),
    [recording, setRecording] = useState(false),
    [attachment, setAttachment] = useState<ChatAttachment | null>(null),
    [replyTo, setReplyTo] = useState<Row | null>(null),
    [reactionFor, setReactionFor] = useState<string | null>(null),
    [hasNew, setHasNew] = useState(false),
    [now, setNow] = useState(() => Date.now());
  const [immediateReplies, setImmediateReplies] = useState(false);
  const dispatchChains = useRef(new Map<string, Promise<void>>());
  const [chatBackendReady, setChatBackendReady] = useState(false);
  const caps = {
    media: rawCaps.media && chatBackendReady,
    replies: rawCaps.replies && chatBackendReady,
    reactions: rawCaps.reactions && chatBackendReady,
  };
  const [draft, setDraft] = useState({
    key: "",
    text: "",
    clientKey: crypto.randomUUID(),
  });
  const current = conversations.find((c) => c.id === selected),
    contact = contacts.find((c) => c.id === current?.contact_id);
  const currentKey = `${org}:${selected}`;
  const [messageScope, setMessageScope] = useState("");
  const messages = useMemo(
    () => (messageScope === currentKey ? rawMessages : []),
    [messageScope, currentKey, rawMessages],
  );
  const activeKey = useRef(currentKey);
  useLayoutEffect(() => {
    activeKey.current = currentKey;
  }, [currentKey]);
  const draftKey =
    org && selected && userId
      ? `disparai:chat-draft:${userId}:${org}:${selected}`
      : "";
  const text = draft.key === draftKey ? draft.text : "";
  const textarea = useRef<HTMLTextAreaElement | null>(null),
    fileInput = useRef<HTMLInputElement | null>(null),
    history = useRef<HTMLDivElement | null>(null),
    stickToBottom = useRef(true),
    messageRequest = useRef(0),
    firstLoad = useRef(true);
  const setText = (value: string) =>
    setDraft((d) => ({
      key: draftKey,
      text: value,
      clientKey: d.key === draftKey ? d.clientKey : crypto.randomUUID(),
    }));
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let live = true;
    setEnabled(false);
    setChatBackendReady(false);
    setImmediateReplies(false);
    setCapsLoading(true);
    setCaps({ media: false, replies: false, reactions: false });
    if (supabase)
      void supabase.auth.getUser().then(({ data }) => {
        if (live) setUserId(data.user?.id ?? "");
      });
    if (org) {
      void operations("readiness", { organization_id: org })
        .then(async (r) => {
          if (!live) return;
          setChatBackendReady(r.chat_media_version === 1);
          setImmediateReplies(r.chat_dispatch_version === 1);
          setEnabled(
            r.human_replies_enabled === true || r.outbound_enabled === true,
          );
          if (r.chat_media_version === 1) {
            const capabilities = await callRpc("chat_capabilities", { org });
            if (live)
              setCaps({
                media: capabilities?.media === true,
                replies: capabilities?.replies === true,
                reactions: capabilities?.reactions === true,
              });
          }
        })
        .catch(() => {})
        .finally(() => {
          if (live) setCapsLoading(false);
        });
    } else setCapsLoading(false);
    return () => {
      live = false;
    };
  }, [org]);
  useEffect(() => {
    if (!draftKey) return;
    try {
      const saved = JSON.parse(localStorage.getItem(draftKey) ?? "null");
      setDraft({
        key: draftKey,
        text: typeof saved?.text === "string" ? saved.text.slice(0, 4096) : "",
        clientKey:
          typeof saved?.clientKey === "string"
            ? saved.clientKey
            : crypto.randomUUID(),
      });
    } catch {
      setDraft({ key: draftKey, text: "", clientKey: crypto.randomUUID() });
    }
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey || draft.key !== draftKey) return;
    try {
      if (draft.text)
        localStorage.setItem(
          draftKey,
          JSON.stringify({ text: draft.text, clientKey: draft.clientKey }),
        );
      else localStorage.removeItem(draftKey);
    } catch {
      /* A blocked local store must not prevent chatting. */
    }
  }, [draft, draftKey]);
  useEffect(() => {
    setMessages([]);
    setLimit(50);
    setAttachment(null);
    setReplyTo(null);
    setRecording(false);
    setEmojiOpen(false);
    setProfileOpen(false);
    setActionsOpen(false);
    setHasNew(false);
    firstLoad.current = true;
    stickToBottom.current = true;
  }, [org, selected]);
  useEffect(() => {
    const closePanels = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProfileOpen(false);
        setEmojiOpen(false);
        setActionsOpen(false);
        setReactionFor(null);
      }
    };
    document.addEventListener("keydown", closePanels);
    return () => document.removeEventListener("keydown", closePanels);
  }, []);
  const attachmentURL = attachment?.url;
  useEffect(
    () => () => {
      if (attachmentURL) URL.revokeObjectURL(attachmentURL);
    },
    [attachmentURL],
  );
  const invalidateMessages = useCallback(() => {
    messageRequest.current++;
  }, []);
  useEffect(() => {
    let active = true;
    const db = supabase;
    async function load() {
      const request = ++messageRequest.current;
      if (!db || !org || !selected) return;
      setMessageLoading(true);
      try {
        const { data, error } = await db
          .from("messages")
          .select("*")
          .eq("organization_id", org)
          .eq("conversation_id", selected)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(limit);
        if (active && request === messageRequest.current) {
          if (error) throw error;
          setMessageScope(`${org}:${selected}`);
          setMessages((data ?? []).reverse() as Row[]);
          setMessageError("");
        }
      } catch {
        if (active)
          setMessageError(
            "Não foi possível carregar as mensagens. Use Atualizar conversa.",
          );
      } finally {
        if (active) setMessageLoading(false);
      }
    }
    void load();
    const channel =
      org && selected && db
        ? db
            .channel("chat-thread:" + org + ":" + selected)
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
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 15000);
    return () => {
      active = false;
      invalidateMessages();
      clearInterval(timer);
      if (db && channel) void db.removeChannel(channel);
    };
  }, [org, selected, limit, revision, invalidateMessages]);
  useEffect(() => {
    if (!messages.length) return;
    const el = history.current;
    if (!el) return;
    if (firstLoad.current || stickToBottom.current) {
      el.scrollTop = el.scrollHeight;
      setHasNew(false);
      firstLoad.current = false;
    } else setHasNew(true);
  }, [messages]);
  useEffect(() => {
    if (org && selected && caps.replies)
      void callRpc("mark_conversation_read", { org, conversation: selected })
        .then(() => refresh())
        .catch(() => {});
  }, [org, selected, caps.replies, refresh]);
  const withinWindow =
    !!current?.last_customer_message_at &&
    now - new Date(String(current.last_customer_message_at)).getTime() <
      86400000;
  const canCompose =
    !!current && current.control === "human" && withinWindow && enabled;
  useEffect(() => {
    const el = textarea.current;
    if (el) {
      el.style.height = "0px";
      el.style.height = Math.min(el.scrollHeight, 140) + "px";
    }
  }, [text, selected, attachment?.kind]);
  const filtered = conversations
    .filter(
      (c) =>
        (viewMode === "all" || conversationHasReply(c)) &&
        (filter === "all" ||
          (filter === "unread" && Number(c.unread_count) > 0) ||
          (filter === "mine" && c.assigned_to === userId) ||
          c.control === filter) &&
        (!connection || c.connection_id === connection) &&
        `${contacts.find((x) => x.id === c.contact_id)?.name ?? ""} ${contacts.find((x) => x.id === c.contact_id)?.phone ?? ""}`
          .toLowerCase()
          .includes(search.toLowerCase()),
    )
    .sort((a, b) =>
      String(b.updated_at ?? b.created_at).localeCompare(
        String(a.updated_at ?? a.created_at),
      ),
    );
  const chooseConversation = (id: string | null) => {
    const next = new URLSearchParams(params);
    if (id) next.set("conversa", id);
    else next.delete("conversa");
    setParams(next);
  };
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
  const readyFile = useCallback((file: File) => {
    try {
      const kind = attachmentKind(file);
      setAttachment({ file, kind, url: URL.createObjectURL(file) });
      setRecording(false);
    } catch (e) {
      notifyError(e);
    }
  }, []);
  async function sendMessage() {
    if (!org || !current || busy || !canCompose) return;
    const capturedKey = currentKey,
      storageKey = draftKey,
      snapshot = text,
      key = draft.clientKey,
      chosen = attachment,
      quoted = replyTo;
    setBusy(true);
    try {
      let asset = chosen?.assetId;
      if (chosen && !asset) {
        const prepared = await uploadChatAttachment(
          org,
          current.id,
          chosen.file,
        );
        asset = prepared.id;
        if (activeKey.current === capturedKey)
          setAttachment((a) =>
            a?.file === chosen.file ? { ...a, assetId: asset } : a,
          );
      }
      const body = chosen?.kind === "audio" ? "" : snapshot;
      let messageId: string;
      if (caps.replies)
        messageId = await callRpc("enqueue_chat_message", {
          org,
          conversation: current.id,
          expected_version: current.control_version,
          dedupe: key,
          text_body: body,
          asset: asset ?? null,
          reply_to: quoted?.id ?? null,
          reaction_emoji: null,
        });
      else {
        if (chosen || quoted)
          throw new Error(
            "Arquivos e respostas vinculadas ainda não estão habilitados nesta conta.",
          );
        messageId = await callRpc("enqueue_reply", {
          org,
          conversation: current.id,
          expected_version: current.control_version,
          text_body: snapshot,
          dedupe: key,
        });
      }
      if (typeof messageId !== "string" || !/^[a-f0-9-]{36}$/i.test(messageId))
        throw new Error(
          "Não foi possível confirmar o registro da resposta. Atualize a conversa antes de tentar novamente.",
        );
      if (immediateReplies) {
        const previous =
          dispatchChains.current.get(capturedKey) ?? Promise.resolve();
        const next = previous
          .catch(() => {})
          .then(async () => {
            try {
              const result = await operations("chat.dispatch", {
                organization_id: org,
                message_id: messageId,
              });
              if (["failed", "cancelled", "uncertain"].includes(result.status))
                toast.error(
                  result.reason ?? "Confira o status da resposta na conversa.",
                );
            } catch {
              toast.error(
                "A resposta foi salva. Não foi possível confirmar o envio imediato; acompanhe o status antes de reenviar.",
              );
            } finally {
              if (activeKey.current === capturedKey) setRevision((v) => v + 1);
            }
          });
        dispatchChains.current.set(capturedKey, next);
        void next.finally(() => {
          if (dispatchChains.current.get(capturedKey) === next)
            dispatchChains.current.delete(capturedKey);
        });
      }
      if (activeKey.current === capturedKey) {
        setMessageScope(capturedKey);
        setMessages((previous) =>
          previous.some((m) => m.id === messageId)
            ? previous
            : [
                ...previous,
                {
                  id: messageId,
                  organization_id: org,
                  created_at: new Date().toISOString(),
                  conversation_id: current.id,
                  direction: "outbound",
                  sender_type: "human",
                  type: chosen?.kind ?? "text",
                  status: "pending",
                  content: {
                    text: body,
                    ...(chosen
                      ? {
                          chat_media: {
                            asset_id: asset,
                            filename: chosen.file.name,
                          },
                        }
                      : {}),
                    ...(quoted ? { context: { local_id: quoted.id } } : {}),
                  },
                },
              ],
        );
        if (chosen?.kind !== "audio")
          setDraft({
            key: storageKey,
            text: "",
            clientKey: crypto.randomUUID(),
          });
        else setDraft((d) => ({ ...d, clientKey: crypto.randomUUID() }));
        setAttachment(null);
        setReplyTo(null);
        stickToBottom.current = true;
        setRevision((v) => v + 1);
      }
      if (chosen?.kind !== "audio")
        try {
          localStorage.removeItem(storageKey);
        } catch {
          /* Optional browser draft. */
        }
      toast.success(
        immediateReplies
          ? "Resposta salva. Enviando pela conexão oficial…"
          : "Resposta adicionada à fila oficial. Acompanhe o status na conversa.",
      );
      void refresh();
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  async function reactTo(m: Row, emoji: string) {
    if (!current || !org || !canCompose || !caps.reactions) return;
    setBusy(true);
    try {
      await callRpc("enqueue_chat_message", {
        org,
        conversation: current.id,
        expected_version: current.control_version,
        dedupe: crypto.randomUUID(),
        text_body: "",
        asset: null,
        reply_to: m.id,
        reaction_emoji: emoji,
      });
      setReactionFor(null);
      setRevision((v) => v + 1);
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  function insertEmoji(emoji: string) {
    const field = textarea.current;
    const from = field?.selectionStart ?? text.length,
      to = field?.selectionEnd ?? text.length;
    setText((text.slice(0, from) + emoji + text.slice(to)).slice(0, 4096));
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(from + emoji.length, from + emoji.length);
    });
  }
  const reactions = new Map<string, Map<string, string>>();
  for (const m of messages) {
    if (
      m.type !== "reaction" ||
      ["failed", "cancelled"].includes(String(m.status))
    )
      continue;
    const value = m.content as {
      reaction?: { message_id?: string; emoji?: string };
      from?: string;
    };
    const r = value.reaction;
    if (!r?.message_id) continue;
    const per = reactions.get(r.message_id) ?? new Map<string, string>();
    per.set(value.from ?? String(m.sender_type), r.emoji ?? "");
    reactions.set(r.message_id, per);
  }
  return (
    <div
      className={`inbox-experience ${current ? "has-conversation" : ""}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes("Files")) e.preventDefault();
      }}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        if (!caps.media || !canCompose) {
          toast.error(
            "Anexos ainda não estão disponíveis para este atendimento.",
          );
          return;
        }
        if (e.dataTransfer.files.length !== 1) {
          toast.error("Envie um arquivo por mensagem.");
          return;
        }
        readyFile(e.dataTransfer.files[0]);
      }}
    >
      <aside className="chat-conversation-list" aria-label="Lista de conversas">
        <header>
          <div>
            <span className="chat-eyebrow">ATENDIMENTO</span>
            <h1>
              Conversas<span aria-hidden="true">{filtered.length}</span>
            </h1>
          </div>
          <button
            type="button"
            className="chat-icon-button"
            aria-label="Atualizar conversas"
            disabled={!org}
            onClick={() => {
              void Promise.all([
                refresh(),
                refreshTemplates(),
                refreshCampaigns(),
              ]);
              setRevision((v) => v + 1);
            }}
          >
            <RefreshCw size={20} />
          </button>
        </header>
        <div
          className="chat-view-toggle"
          role="group"
          aria-label="Exibição da caixa de entrada"
        >
          <button
            type="button"
            aria-pressed={viewMode === "replied"}
            onClick={() => chooseView("replied")}
          >
            Com resposta
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "all"}
            onClick={() => chooseView("all")}
          >
            Todas / disparos
          </button>
        </div>
        <p className="chat-view-explanation">
          {viewMode === "replied"
            ? "Somente contatos que já enviaram mensagem."
            : "Inclui disparos que ainda não receberam resposta."}
        </p>
        <div className="chat-list-search">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Buscar conversa"
          />
        </div>
        <div className="chat-list-tabs">
          <button
            className={filter === "all" ? "active" : ""}
            onClick={() => setFilter("all")}
          >
            Todas
          </button>
          <button
            className={filter === "unread" ? "active" : ""}
            onClick={() => setFilter("unread")}
          >
            Não lidas
          </button>
          <button
            className={filter === "mine" ? "active" : ""}
            onClick={() => setFilter("mine")}
          >
            Minhas
          </button>
          <button
            type="button"
            className={filtersOpen ? "active" : ""}
            aria-label="Filtrar conversas"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((v) => !v)}
          >
            <SlidersHorizontal size={17} />
          </button>
        </div>
        {filtersOpen && (
          <div className="chat-filters">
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
                ].map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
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
        )}
        {error && (
          <p className="chat-inline-alert" role="alert">
            {error}
          </p>
        )}
        <div className="chat-list-scroll">
          {loading && !conversations.length ? (
            <Loading />
          ) : filtered.length ? (
            filtered.map((c) => {
              const person = contacts.find((x) => x.id === c.contact_id),
                name = String(person?.name ?? "Contato");
              return (
                <button
                  type="button"
                  className={`chat-conversation-item ${selected === c.id ? "active" : ""}`}
                  key={c.id}
                  onClick={() => chooseConversation(c.id)}
                >
                  <span
                    className={`chat-avatar ${c.control === "ai" ? "ai-avatar" : ""}`}
                  >
                    {name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="chat-conversation-copy">
                    <span>
                      <b>{name}</b>
                      <time>{chatTime(c.updated_at ?? c.created_at)}</time>
                    </span>
                    <span className="chat-conversation-preview">
                      {String(
                        c.last_message_preview ??
                          person?.phone ??
                          "Conversa registrada",
                      )}
                    </span>
                    <span className="chat-conversation-meta">
                      <span>
                        {c.control === "ai" ? (
                          <Bot size={12} />
                        ) : (
                          <UserRound size={12} />
                        )}{" "}
                        {c.control === "ai"
                          ? "IA"
                          : c.control === "closed"
                            ? "Encerrada"
                            : "Humano"}
                      </span>
                      {Number(c.unread_count) > 0 && (
                        <strong>
                          {Number(c.unread_count) > 99
                            ? "99+"
                            : String(c.unread_count)}
                        </strong>
                      )}
                    </span>
                  </span>
                </button>
              );
            })
          ) : (
            <Empty
              title={
                viewMode === "replied"
                  ? "Nenhuma resposta por aqui"
                  : "Nenhuma conversa"
              }
              description={
                viewMode === "replied"
                  ? "As conversas aparecem quando o contato responde. Para acompanhar os envios, selecione Todas / disparos."
                  : "As conversas aparecem após um envio oficial ou uma mensagem recebida."
              }
              icon={<MessagesSquare size={30} />}
            />
          )}
        </div>
        <div className="chat-list-footer">
          <ShieldCheck size={14} />
          Conversas protegidas da sua empresa
        </div>
      </aside>
      <section className="chat-thread" aria-label="Conversa selecionada">
        {current ? (
          <>
            <header className="chat-thread-header">
              <button
                type="button"
                className="chat-icon-button chat-back-button"
                aria-label="Voltar para conversas"
                onClick={() => chooseConversation(null)}
              >
                <ArrowLeft size={23} />
              </button>
              <span className="chat-avatar">
                {String(contact?.name ?? "Contato")
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
              <button
                className="chat-contact-heading"
                onClick={() => setProfileOpen(true)}
              >
                <h2>{String(contact?.name ?? "Conversa")}</h2>
                <span>
                  {String(contact?.phone ?? "")}
                  <span className="chat-control-indicator">
                    {current.control === "ai"
                      ? "IA ativa"
                      : current.control === "human"
                        ? "Controle humano"
                        : "Encerrada"}
                  </span>
                </span>
              </button>
              <div className="chat-header-actions">
                <button
                  type="button"
                  className="chat-icon-button"
                  aria-label="Atualizar conversa"
                  onClick={() => {
                    void Promise.all([
                      refresh(),
                      refreshTemplates(),
                      refreshCampaigns(),
                    ]);
                    setRevision((v) => v + 1);
                  }}
                >
                  <RefreshCw size={19} />
                </button>
                <button
                  type="button"
                  className="chat-icon-button"
                  aria-label="Detalhes do contato"
                  onClick={() => setProfileOpen((v) => !v)}
                >
                  <Info size={21} />
                </button>
                <button
                  type="button"
                  className="chat-icon-button"
                  aria-label="Ações do atendimento"
                  aria-expanded={actionsOpen}
                  onClick={() => setActionsOpen((v) => !v)}
                >
                  <MoreVertical size={21} />
                </button>
              </div>
            </header>
            <div
              className={`chat-session-actions ${actionsOpen ? "actions-expanded" : ""}`}
            >
              <span>
                <span
                  className={
                    current.control === "ai" ? "chat-ai-dot" : "chat-human-dot"
                  }
                />
                {current.control === "ai"
                  ? "A IA está atendendo esta conversa."
                  : current.control === "closed"
                    ? "Atendimento encerrado."
                    : "Você está no atendimento humano."}
              </span>
              <div>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void control("human")}
                >
                  <UserRound size={14} />
                  Assumir / pausar IA
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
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
            </div>
            <div
              className="chat-message-scroll"
              ref={history}
              onScroll={() => {
                const el = history.current;
                if (el) {
                  stickToBottom.current =
                    el.scrollHeight - el.scrollTop - el.clientHeight < 100;
                  if (stickToBottom.current) setHasNew(false);
                }
              }}
              aria-live="polite"
            >
              <div className="chat-security-note">
                <ShieldCheck size={14} />
                Mensagens oficiais · histórico sincronizado com sua empresa
              </div>
              {messages.length >= limit && (
                <button
                  type="button"
                  className="chat-load-older"
                  disabled={messageLoading}
                  onClick={() => {
                    stickToBottom.current = false;
                    setLimit((v) => Math.min(v + 50, 1000));
                  }}
                >
                  Carregar mensagens anteriores
                </button>
              )}
              {messageError && (
                <p className="chat-inline-alert" role="alert">
                  {messageError}
                </p>
              )}
              {messageLoading && !messages.length ? (
                <Loading />
              ) : (
                messages.map((m, index) => {
                  const content = m.content as {
                    context?: {
                      local_id?: string;
                      message_id?: string;
                      id?: string;
                    };
                    reaction?: { message_id?: string; emoji?: string };
                  };
                  if (
                    m.type === "reaction" &&
                    messages.some(
                      (original) =>
                        original.external_id === content.reaction?.message_id,
                    ) &&
                    !["failed", "cancelled"].includes(String(m.status))
                  )
                    return null;
                  const quote = messages.find(
                    (q) =>
                      q.id === content.context?.local_id ||
                      (q.external_id &&
                        q.external_id ===
                          (content.context?.message_id ?? content.context?.id)),
                  );
                  const day = new Date(m.created_at).toLocaleDateString(
                      "pt-BR",
                    ),
                    previous = index
                      ? new Date(
                          messages[index - 1].created_at,
                        ).toLocaleDateString("pt-BR")
                      : "";
                  const media = [
                      "image",
                      "audio",
                      "video",
                      "document",
                      "sticker",
                    ].includes(String(m.type)),
                    out = m.direction === "outbound";
                  const reactionList = [
                    ...(reactions.get(String(m.external_id))?.values() ?? []),
                  ].filter(Boolean);
                  return (
                    <div key={m.id} className="chat-message-group">
                      {day !== previous && (
                        <div className="chat-day-divider">
                          <span>{day}</span>
                        </div>
                      )}
                      <article
                        className={`chat-bubble ${out ? "outbound" : "inbound"} ${m.status === "failed" ? "message-failed" : ""}`}
                      >
                        <div className="chat-bubble-menu">
                          <button
                            type="button"
                            aria-label="Responder esta mensagem"
                            disabled={
                              !canCompose || !caps.replies || !m.external_id
                            }
                            onClick={() => {
                              setReplyTo(m);
                              textarea.current?.focus();
                            }}
                          >
                            <Reply size={15} />
                          </button>
                          <button
                            type="button"
                            aria-label="Copiar mensagem"
                            onClick={() => {
                              void (
                                navigator.clipboard
                                  ? navigator.clipboard.writeText(
                                      messageText(m),
                                    )
                                  : Promise.reject(
                                      new Error("Clipboard unavailable"),
                                    )
                              )
                                .then(() => toast.success("Mensagem copiada."))
                                .catch(() =>
                                  toast.error("Não foi possível copiar."),
                                );
                            }}
                          >
                            <Copy size={14} />
                          </button>
                          <button
                            type="button"
                            aria-label="Reagir à mensagem"
                            disabled={
                              !canCompose || !caps.reactions || !m.external_id
                            }
                            onClick={() =>
                              setReactionFor(reactionFor === m.id ? null : m.id)
                            }
                          >
                            <Smile size={15} />
                          </button>
                        </div>
                        {reactionFor === m.id && (
                          <div className="chat-reaction-picker">
                            {reactionOptions.map((emoji) => (
                              <button
                                type="button"
                                key={emoji}
                                onClick={() => void reactTo(m, emoji)}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}
                        {m.sender_type === "ai" && (
                          <span className="chat-ai-label">
                            <Bot size={12} />
                            Agente de IA
                          </span>
                        )}
                        {quote && (
                          <div className="chat-quoted-message">
                            <b>
                              {quote.direction === "outbound"
                                ? "Você"
                                : String(contact?.name ?? "Contato")}
                            </b>
                            <span>{messageText(quote)}</span>
                          </div>
                        )}
                        {media && org && (
                          <ChatMedia
                            key={m.id}
                            org={org}
                            message={m}
                            enabled={caps.media}
                          />
                        )}
                        {m.type === "template" && org && (
                          <TemplateMessage
                            org={org}
                            template={historicalTemplate(
                              m,
                              templates,
                              campaigns,
                            )}
                            loading={templatesLoading || campaignsLoading}
                          />
                        )}
                        {m.type !== "template" &&
                          (!media ||
                            (typeof (m.content as { text?: unknown }).text ===
                              "string" &&
                              (m.content as { text: string }).text) ||
                            (m.content as Record<string, { caption?: string }>)[
                              String(m.type)
                            ]?.caption) && (
                            <p>
                              <ChatText text={messageText(m)} />
                            </p>
                          )}
                        <div
                          className={`chat-message-meta ${m.status === "read" ? "is-read" : ""}`}
                        >
                          <time>{chatTime(m.created_at)}</time>
                          {out && (
                            <span
                              title={
                                chatStatus[String(m.status)] ?? String(m.status)
                              }
                            >
                              {m.status === "pending" ? (
                                <Clock3 size={13} />
                              ) : m.status === "sent" ? (
                                <Check size={15} />
                              ) : ["failed", "uncertain", "cancelled"].includes(
                                  String(m.status),
                                ) ? (
                                <AlertCircle size={14} />
                              ) : (
                                <CheckCheck size={16} />
                              )}
                              <span className="sr-only">
                                {chatStatus[String(m.status)] ??
                                  String(m.status)}
                              </span>
                            </span>
                          )}
                        </div>
                        {m.status === "failed" && (
                          <small className="chat-message-failure">
                            Não enviada. Confira a conexão e o retorno da Meta
                            antes de tentar novamente.
                          </small>
                        )}
                        {reactionList.length > 0 && (
                          <div className="chat-reactions">
                            {reactionList.map((emoji, i) => (
                              <span key={i}>{emoji}</span>
                            ))}
                          </div>
                        )}
                      </article>
                    </div>
                  );
                })
              )}
              {!messageLoading && !messages.length && !messageError && (
                <div className="chat-empty-thread">
                  <MessagesSquare size={32} />
                  <p>Este é o início do histórico desta conversa.</p>
                </div>
              )}
            </div>
            {hasNew && (
              <button
                type="button"
                className="chat-new-messages"
                onClick={() => {
                  const el = history.current;
                  if (el) el.scrollTop = el.scrollHeight;
                  stickToBottom.current = true;
                  setHasNew(false);
                }}
              >
                Novas mensagens
                <ChevronDown size={16} />
              </button>
            )}
            <div className="chat-composer-area">
              {!withinWindow && (
                <p className="chat-window-notice">
                  Janela de 24 horas encerrada. Use um{" "}
                  <Link to="/campanhas/nova">template aprovado</Link> para
                  retomar o contato.
                </p>
              )}
              {!enabled && (
                <p className="chat-window-notice">
                  O envio de respostas ainda não está habilitado nesta conta.
                </p>
              )}
              {!capsLoading && !caps.media && (
                <p className="chat-capability-note">
                  Envio de arquivos, áudio e respostas vinculadas ainda não está
                  disponível nesta conta. Texto e emojis continuam disponíveis.
                </p>
              )}
              {replyTo && (
                <div className="chat-reply-preview">
                  <Reply size={19} />
                  <div>
                    <b>
                      Respondendo a{" "}
                      {replyTo.direction === "outbound"
                        ? "você"
                        : String(contact?.name ?? "contato")}
                    </b>
                    <span>{messageText(replyTo)}</span>
                  </div>
                  <button
                    type="button"
                    aria-label="Cancelar resposta vinculada"
                    onClick={() => setReplyTo(null)}
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
              {attachment && (
                <div className="chat-attachment-preview">
                  {attachment.kind === "image" ? (
                    <img src={attachment.url} alt="Prévia do anexo" />
                  ) : attachment.kind === "audio" ? (
                    <audio src={attachment.url} controls />
                  ) : attachment.kind === "video" ? (
                    <video src={attachment.url} controls playsInline />
                  ) : (
                    <FileText size={32} />
                  )}
                  <div>
                    <b>{attachment.file.name}</b>
                    <span>
                      {(attachment.file.size / 1024).toFixed(0)} KB ·{" "}
                      {attachment.kind === "audio"
                        ? "Áudio sem legenda"
                        : "Até 1.024 caracteres de legenda"}
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    aria-label="Remover anexo"
                    onClick={() => setAttachment(null)}
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
              {recording ? (
                <VoiceRecorder
                  onReady={readyFile}
                  onClose={() => setRecording(false)}
                />
              ) : (
                <form
                  className="chat-message-composer"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendMessage();
                  }}
                >
                  {emojiOpen && (
                    <EmojiPicker
                      onSelect={insertEmoji}
                      onClose={() => setEmojiOpen(false)}
                    />
                  )}
                  <button
                    type="button"
                    className="chat-icon-button"
                    aria-label="Abrir emojis"
                    disabled={
                      !canCompose || busy || attachment?.kind === "audio"
                    }
                    onClick={() => setEmojiOpen((v) => !v)}
                  >
                    <Smile size={23} />
                  </button>
                  <button
                    type="button"
                    className="chat-icon-button"
                    aria-label="Anexar arquivo"
                    disabled={!canCompose || busy || !caps.media}
                    title={
                      !caps.media
                        ? "Recurso ainda não habilitado nesta conta"
                        : "Imagens, vídeos, áudios e documentos"
                    }
                    onClick={() => fileInput.current?.click()}
                  >
                    <Paperclip size={22} />
                  </button>
                  <input
                    type="file"
                    ref={fileInput}
                    hidden
                    accept={CHAT_ACCEPT}
                    aria-label="Selecionar anexo da conversa"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) readyFile(file);
                      e.target.value = "";
                    }}
                  />
                  <textarea
                    ref={textarea}
                    aria-label="Resposta ao cliente"
                    placeholder={
                      current.control !== "human"
                        ? "Assuma o atendimento para responder"
                        : attachment?.kind === "audio"
                          ? "Áudio pronto para enviar"
                          : attachment
                            ? "Adicionar legenda…"
                            : "Digite uma mensagem"
                    }
                    value={attachment?.kind === "audio" ? "" : text}
                    disabled={
                      !canCompose || busy || attachment?.kind === "audio"
                    }
                    maxLength={attachment ? 1024 : 4096}
                    rows={1}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={(e) => {
                      if (
                        e.key === "Enter" &&
                        !e.shiftKey &&
                        !e.nativeEvent.isComposing
                      ) {
                        e.preventDefault();
                        if (text.trim() || attachment) void sendMessage();
                      }
                    }}
                    onPaste={(e) => {
                      const file = e.clipboardData.files[0];
                      if (file) {
                        e.preventDefault();
                        if (caps.media && canCompose) readyFile(file);
                        else
                          toast.error(
                            "Recurso ainda não habilitado nesta conta.",
                          );
                      }
                    }}
                  />
                  {!text.trim() && !attachment && (
                    <button
                      type="button"
                      className="chat-icon-button chat-mic"
                      aria-label="Gravar áudio"
                      disabled={!canCompose || busy || !caps.media}
                      title={
                        !caps.media
                          ? "Áudio ainda não habilitado nesta conta"
                          : "Gravar mensagem de voz"
                      }
                      onClick={() => setRecording(true)}
                    >
                      <Mic size={22} />
                    </button>
                  )}
                  <button
                    type="submit"
                    className="chat-send-button"
                    aria-label="Enviar resposta"
                    disabled={
                      busy || !canCompose || (!text.trim() && !attachment)
                    }
                  >
                    {busy ? (
                      <LoaderCircle className="metric-spin" size={21} />
                    ) : (
                      <Send size={21} />
                    )}
                  </button>
                </form>
              )}
              <div className="chat-composer-hint">
                <span>
                  <ShieldCheck size={11} />
                  Envio pela API oficial
                </span>
                <span>
                  {busy
                    ? "Preparando mensagem…"
                    : "Enter envia · Shift + Enter quebra a linha"}
                </span>
              </div>
            </div>
          </>
        ) : (
          <div className="chat-welcome">
            <div className="chat-welcome-orbit">
              <MessagesSquare size={57} />
              <span />
            </div>
            <span className="chat-eyebrow">CONEXÕES QUE APROXIMAM</span>
            <h2>Seu atendimento, em uma boa conversa.</h2>
            <p>
              Selecione uma conversa para responder, enviar arquivos e
              acompanhar cada interação com o seu público.
            </p>
            <div>
              <ShieldCheck size={16} />
              Histórico protegido · atendimento humano e IA
            </div>
          </div>
        )}
      </section>
      {profileOpen && current && (
        <>
          <button
            type="button"
            className="chat-drawer-scrim"
            aria-label="Fechar painel do contato"
            onClick={() => setProfileOpen(false)}
          />
          <ConversationDetails
            org={org}
            current={current}
            contact={contact}
            agents={agents}
            members={members}
            notes={notes}
            refresh={refresh}
            refreshNotes={refreshNotes}
            onClose={() => setProfileOpen(false)}
          />
        </>
      )}
    </div>
  );
}
