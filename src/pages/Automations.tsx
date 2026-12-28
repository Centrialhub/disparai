import { useState } from "react";
import { Plus, Pencil, Trash2, Workflow } from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Dialog } from "../components/ui/dialog";
import {
  PageHead,
  Panel,
  Empty,
  Field,
  Loading,
  Badge,
  Submit,
} from "../components/common";
import { useRows, notifyError, type Row } from "../lib/data";
import { resource, useManager } from "../lib/operations";
const triggers: Record<string, string> = {
  new_message: "Nova mensagem",
  campaign_reply: "Resposta de campanha",
  keyword: "Palavra-chave",
  human_requested: "Solicitação de atendimento humano",
};
const actions: Record<string, string> = {
  pause_ai: "Pausar IA",
  activate_ai: "Ativar agente",
  add_tag: "Adicionar etiqueta",
  assign: "Atribuir atendente",
  set_status: "Alterar status comercial",
};
export function Automations({ org }: { org: string | null }) {
  const { rows, loading, error, refresh } = useRows("automation_rules", org);
  const { rows: agents } = useRows("ai_agents", org);
  const { rows: tags } = useRows("tags", org);
  const { rows: members } = useRows("organization_members", org);
  const { rows: logs } = useRows("audit_logs", org);
  const manage = useManager(org);
  const [open, setOpen] = useState(false),
    [editing, setEditing] = useState<Row | null>(null),
    [name, setName] = useState(""),
    [trigger, setTrigger] = useState("new_message"),
    [keyword, setKeyword] = useState(""),
    [action, setAction] = useState("pause_ai"),
    [value, setValue] = useState(""),
    [active, setActive] = useState(false),
    [busy, setBusy] = useState(false);
  function edit(r?: Row) {
    setEditing(r ?? null);
    setName(String(r?.name ?? ""));
    setTrigger(String(r?.trigger ?? "new_message"));
    setKeyword(String((r?.conditions as { keyword?: string })?.keyword ?? ""));
    const a = (r?.actions as { type: string; value?: string }[])?.[0];
    setAction(a?.type ?? "pause_ai");
    setValue(a?.value ?? "");
    setActive(r?.active === true);
    setOpen(true);
  }
  const values =
    action === "activate_ai"
      ? agents
          .filter((a) => a.status === "published")
          .map((a) => ({ id: a.id, label: String(a.name) }))
      : action === "add_tag"
        ? tags.map((t) => ({ id: t.id, label: String(t.name) }))
        : action === "assign"
          ? members.map((m) => ({
              id: String(m.user_id),
              label: `${String(m.user_id).slice(0, 8)} · ${String(m.role)}`,
            }))
          : ["new", "qualified", "won", "lost"].map((s) => ({
              id: s,
              label: (
                {
                  new: "Novo",
                  qualified: "Qualificado",
                  won: "Ganho",
                  lost: "Perdido",
                } as Record<string, string>
              )[s],
            }));
  return (
    <>
      <PageHead
        title="Automações"
        description="Regras simples executadas sobre mensagens reais recebidas por webhook."
        action={
          <Button disabled={!manage} onClick={() => edit()}>
            <Plus size={16} />
            Nova regra
          </Button>
        }
      />
      <p className="notice">
        Descadastro e controle humano prevalecem sobre as regras. Estas ações
        não enviam mensagens nem alteram configurações da Evolution.
      </p>
      {error && <p className="notice error">{error}</p>}
      <Panel title="Regras da empresa">
        {loading ? (
          <Loading />
        ) : rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Regra</th>
                  <th>Gatilho</th>
                  <th>Status</th>
                  <th>Execuções registradas</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{String(r.name)}</td>
                    <td>{triggers[String(r.trigger)] ?? String(r.trigger)}</td>
                    <td>
                      <Badge tone={r.active ? "green" : "neutral"}>
                        {r.active ? "Ativa" : "Pausada"}
                      </Badge>
                    </td>
                    <td>
                      {
                        logs.filter(
                          (l) =>
                            l.action === "automation.executed" &&
                            l.entity_id === r.id,
                        ).length
                      }{" "}
                      no histórico carregado
                    </td>
                    <td>
                      <div className="actions">
                        <Button
                          variant="ghost"
                          aria-label={"Editar " + r.name}
                          disabled={!manage}
                          onClick={() => edit(r)}
                        >
                          <Pencil size={16} />
                        </Button>
                        <Button
                          variant="ghost"
                          aria-label={"Excluir " + r.name}
                          disabled={!manage || busy}
                          onClick={async () => {
                            if (!confirm("Excluir esta regra?")) return;
                            try {
                              await resource(org, "automation", "delete", r.id);
                              await refresh();
                            } catch (e) {
                              notifyError(e);
                            }
                          }}
                        >
                          <Trash2 size={16} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Nenhuma regra cadastrada"
            description="Crie uma regra com gatilho e ação. Ela será avaliada apenas em eventos recebidos e autenticados."
            icon={<Workflow />}
          />
        )}
      </Panel>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={editing ? "Editar regra" : "Nova regra"}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await resource(org, "automation", "save", editing?.id ?? null, {
                name,
                trigger,
                conditions: { keyword },
                actions: [{ type: action, value }],
                active,
              });
              toast.success("Regra salva.");
              setOpen(false);
              await refresh();
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nome da regra">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              maxLength={120}
              required
            />
          </Field>
          <Field label="Gatilho">
            <select
              value={trigger}
              onChange={(e) => setTrigger(e.target.value)}
            >
              {Object.entries(triggers).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          {trigger === "keyword" && (
            <Field label="Palavra-chave">
              <input
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                required
                maxLength={100}
              />
            </Field>
          )}
          <Field label="Ação">
            <select
              value={action}
              onChange={(e) => {
                setAction(e.target.value);
                setValue("");
              }}
            >
              {Object.entries(actions).map(([k, l]) => (
                <option value={k} key={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          {action !== "pause_ai" && (
            <Field label="Valor da ação">
              <select
                value={value}
                onChange={(e) => setValue(e.target.value)}
                required
              >
                <option value="">Selecione</option>
                {values.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </Field>
          )}
          <label className="check-row">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            Ativar regra
          </label>
          <Submit busy={busy}>Salvar regra</Submit>
        </form>
      </Dialog>
    </>
  );
}
