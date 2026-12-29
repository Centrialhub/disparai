import { useState } from "react";
import { X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../ui/button";
import { Field } from "../common";
import { callRpc } from "../../lib/operations";
import { notifyError, type Row } from "../../lib/data";
import { date } from "../../lib/utils";
export function ConversationDetails({
  org,
  current,
  contact,
  agents,
  members,
  notes,
  refresh,
  refreshNotes,
  onClose,
}: {
  org: string | null;
  current: Row;
  contact: Row | undefined;
  agents: Row[];
  members: Row[];
  notes: Row[];
  refresh: () => Promise<void>;
  refreshNotes: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false),
    [note, setNote] = useState("");
  return (
    <aside className="chat-contact-drawer" aria-label="Detalhes do contato">
      <button
        type="button"
        className="chat-drawer-close"
        aria-label="Fechar detalhes"
        onClick={onClose}
      >
        <X size={22} />
      </button>
      <div className="settings-body">
        <h2>Perfil do contato</h2>
        <p>
          <b>{String(contact?.name ?? "—")}</b>
        </p>
        <p>{String(contact?.phone ?? "—")}</p>
        <p>Origem: {String(contact?.source ?? "—")}</p>
        <p>Status comercial: {String(current.commercial_status ?? "new")}</p>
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
            <select name="agent" defaultValue={String(current.agent_id ?? "")}>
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
    </aside>
  );
}
