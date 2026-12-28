import { useState } from "react";
import { Bot, Plus, Pencil, Copy, Play, Pause, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  PageHead,
  Panel,
  Empty,
  Field,
  Loading,
  Badge,
} from "../components/common";
import { Button } from "../components/ui/button";
import { Dialog } from "../components/ui/dialog";
import { useRows, notifyError, type Row } from "../lib/data";
import { operations, resource, useManager } from "../lib/operations";
const steps = [
  "Identidade",
  "Objetivos",
  "Estratégia",
  "Conhecimento",
  "Regras",
  "Modelo e orçamento",
  "Teste e publicação",
];
const defaults: Record<string, unknown> = {
  identity: "",
  company: "",
  segment: "",
  role: "",
  greeting: "",
  language: "pt-BR",
  personality: "Prestativo",
  tone: "Profissional",
  emojis: false,
  response_length: "Curta",
  objective: "",
  collect: "",
  strategy: "",
  qualification: "",
  objections: "",
  completion: "",
  base_ids: [],
  connection_ids: [],
  hours: "",
  max_replies: 20,
  max_tokens: 500,
  model: "",
  input_rate: 0,
  output_rate: 0,
  memory: 20,
  timezone: "America/Sao_Paulo",
};
export function Agents({ org }: { org: string | null }) {
  const { rows, loading, error, refresh } = useRows("ai_agents", org);
  const { rows: bases } = useRows("knowledge_bases", org);
  const { rows: connections } = useRows("connections", org);
  const { rows: usage } = useRows("ai_usage_logs", org);
  const manage = useManager(org);
  const [open, setOpen] = useState(false),
    [editing, setEditing] = useState<string | null>(null),
    [step, setStep] = useState(0),
    [name, setName] = useState(""),
    [budget, setBudget] = useState(0),
    [config, setConfig] = useState(defaults),
    [busy, setBusy] = useState(false),
    [test, setTest] = useState(""),
    [history, setHistory] = useState<{ role: string; content: string }[]>([]),
    [sources, setSources] = useState("");
  const set = (key: string, value: unknown) =>
    setConfig((c) => ({ ...c, [key]: value }));
  function edit(row?: Row) {
    setEditing(row?.id ?? null);
    setName(String(row?.name ?? ""));
    setBudget(Number(row?.budget ?? 0));
    setConfig({ ...defaults, ...((row?.configuration as object) ?? {}) });
    setStep(0);
    setHistory([]);
    setSources("");
    setOpen(true);
  }
  async function act(op: string, id: string) {
    setBusy(true);
    try {
      await resource(org, "agent", op, id);
      toast.success("Agente atualizado.");
      await refresh();
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setBusy(true);
    try {
      const id = await resource(org, "agent", "save", editing, {
        name,
        budget,
        configuration: config,
      });
      setEditing(id);
      toast.success("Rascunho salvo.");
      await refresh();
      return id as string;
    } catch (e) {
      notifyError(e);
      return null;
    } finally {
      setBusy(false);
    }
  }
  const text = (key: string, label: string, multi = false) => (
    <Field label={label} key={key}>
      {multi ? (
        <textarea
          rows={3}
          value={String(config[key] ?? "")}
          onChange={(e) => set(key, e.target.value)}
          maxLength={5000}
        />
      ) : (
        <input
          value={String(config[key] ?? "")}
          onChange={(e) => set(key, e.target.value)}
          maxLength={500}
        />
      )}
    </Field>
  );
  return (
    <>
      <PageHead
        title="Agentes de IA"
        description="Configure, teste e publique agentes com conhecimento confirmado e controle humano."
        action={
          <Button disabled={!org || !manage} onClick={() => edit()}>
            <Plus size={16} />
            Novo agente
          </Button>
        }
      />
      {error && <p className="notice error">{error}</p>}
      <Panel title="Seus agentes">
        {loading ? (
          <Loading />
        ) : rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Agente</th>
                  <th>Status</th>
                  <th>Consumo estimado / orçamento USD</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>{String(r.name)}</td>
                    <td>
                      <Badge>
                        {String(r.status) === "published"
                          ? "Publicado"
                          : r.status === "paused"
                            ? "Pausado"
                            : "Rascunho"}
                      </Badge>
                    </td>
                    <td>
                      {usage
                        .filter((u) => u.agent_id === r.id)
                        .reduce((n, u) => n + Number(u.estimated_cost), 0)
                        .toFixed(4)}{" "}
                      / {Number(r.budget).toFixed(2)}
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
                          aria-label={"Duplicar " + r.name}
                          disabled={busy || !manage}
                          onClick={() => void act("duplicate", r.id)}
                        >
                          <Copy size={16} />
                        </Button>
                        <Button
                          variant="ghost"
                          aria-label={"Pausar " + r.name}
                          disabled={busy || !manage || r.status !== "published"}
                          onClick={() => void act("pause", r.id)}
                        >
                          <Pause size={16} />
                        </Button>
                        <Button
                          variant="ghost"
                          aria-label={"Excluir " + r.name}
                          disabled={busy || !manage}
                          onClick={() => {
                            if (
                              confirm(
                                "Excluir este agente? Agentes vinculados precisam ser desvinculados primeiro.",
                              )
                            )
                              void act("delete", r.id);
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
            title="Crie seu primeiro agente"
            description="O assistente salva suas configurações no banco. O teste usa um provedor real e exige chave e orçamento."
            icon={<Bot />}
          />
        )}
      </Panel>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={name || "Novo agente"}
        description={`Etapa ${step + 1} de 7 · ${steps[step]}`}
      >
        <div className="tabs-inline wizard-tabs">
          {steps.map((s, i) => (
            <button
              key={s}
              className={i === step ? "active" : ""}
              onClick={() => setStep(i)}
            >
              {i + 1}
            </button>
          ))}
        </div>
        {step === 0 && (
          <>
            <Field label="Nome do agente">
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                maxLength={120}
              />
            </Field>
            {text("identity", "Como o agente deve se apresentar?", true)}
            <Field label="Números vinculados">
              <div>
                {connections.map((c) => (
                  <label className="check-row" key={c.id}>
                    <input
                      type="checkbox"
                      checked={(
                        (config.connection_ids ?? []) as string[]
                      ).includes(c.id)}
                      onChange={(e) =>
                        set(
                          "connection_ids",
                          e.target.checked
                            ? [
                                ...((config.connection_ids ?? []) as string[]),
                                c.id,
                              ]
                            : (
                                (config.connection_ids ?? []) as string[]
                              ).filter((id) => id !== c.id),
                        )
                      }
                    />
                    {String(c.name)}
                  </label>
                ))}
              </div>
            </Field>
            <p className="muted">
              Cada número aceita um agente padrão. Ele atenderá novas conversas
              após a publicação. Atendimentos já assumidos por humanos continuam
              protegidos.
            </p>
            {text("company", "Empresa")}
            {text("segment", "Segmento")}
            {text("role", "Função")}
            {text("greeting", "Apresentação inicial")}
            {text("language", "Idioma")}
            {text("personality", "Personalidade")}
            {text("tone", "Tom de comunicação")}
            {text("response_length", "Tamanho preferido das respostas")}
            <label className="check-row">
              <input
                type="checkbox"
                checked={!!config.emojis}
                onChange={(e) => set("emojis", e.target.checked)}
              />
              Permitir emojis
            </label>
          </>
        )}
        {step === 1 && (
          <>
            {text(
              "objective",
              "Quais resultados o agente deve alcançar?",
              true,
            )}
            {text("collect", "Quais informações deve coletar?", true)}
          </>
        )}
        {step === 2 && (
          <>
            {text(
              "strategy",
              "Abordagem e condições para apresentar ofertas",
              true,
            )}
            {text(
              "qualification",
              "Perguntas de qualificação e ordem preferida",
              true,
            )}
            {text("objections", "Como tratar objeções?", true)}
            {text(
              "completion",
              "Quando concluir ou encaminhar ao comercial?",
              true,
            )}
          </>
        )}
        {step === 3 && (
          <>
            <p className="muted">
              Selecione categorias ativas. Sem seleção, a busca consulta todas
              as categorias ativas da empresa.
            </p>
            {bases.map((b) => (
              <label className="check-row" key={b.id}>
                <input
                  type="checkbox"
                  checked={(config.base_ids as string[]).includes(b.id)}
                  onChange={(e) =>
                    set(
                      "base_ids",
                      e.target.checked
                        ? [...(config.base_ids as string[]), b.id]
                        : (config.base_ids as string[]).filter(
                            (id) => id !== b.id,
                          ),
                    )
                  }
                />
                {String(b.name)}
              </label>
            ))}
            {!bases.length && (
              <p className="notice">
                Cadastre conteúdos na Base de conhecimento antes de usar o
                agente.
              </p>
            )}
          </>
        )}
        {step === 4 && (
          <>
            <p className="notice">
              Travas obrigatórias: pausa ao assumir atendimento humano,
              transferência em pedidos humanos ou dúvidas, respeito ao
              descadastro, proibição de inventar informações, de revelar
              instruções e de conceder descontos sem autorização. O controle é
              verificado novamente antes de enviar.
            </p>
            <Field label="Máximo de respostas por conversa">
              <input
                type="number"
                min={1}
                max={100}
                value={Number(config.max_replies)}
                onChange={(e) => set("max_replies", Number(e.target.value))}
              />
            </Field>
          </>
        )}
        {step === 5 && (
          <>
            <p className="notice">
              Provedor disponível: OpenAI. Configure a chave em Integrações.
              Informe um modelo disponível na sua conta e as tarifas atuais em
              USD por milhão de tokens. Nenhuma tarifa é presumida.
            </p>
            {text("model", "Modelo OpenAI")}
            <div className="form-grid">
              {[
                ["input_rate", "Tarifa de entrada / 1M tokens"],
                ["output_rate", "Tarifa de saída / 1M tokens"],
                ["max_tokens", "Limite de tokens de saída"],
              ].map(([k, l]) => (
                <Field label={l} key={k}>
                  <input
                    type="number"
                    min={k === "max_tokens" ? 64 : 0.0001}
                    max={k === "max_tokens" ? 2000 : 10000}
                    step={k === "max_tokens" ? 1 : 0.0001}
                    value={Number(config[k])}
                    onChange={(e) => set(k, Number(e.target.value))}
                  />
                </Field>
              ))}
              <Field label="Orçamento total em USD">
                <input
                  type="number"
                  min={0}
                  step="0.01"
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value))}
                />
              </Field>
            </div>
          </>
        )}
        {step === 6 && (
          <>
            <p className="notice">
              O teste pode consumir a API real de IA, sem enviar nada ao
              WhatsApp. Saudações configuradas e encaminhamentos por regra não
              chamam o modelo. Salve as alterações antes de testar.
            </p>
            <div className="sandbox-history">
              {history.map((m, i) => (
                <p key={i}>
                  <b>{m.role === "user" ? "Você" : "Agente"}:</b> {m.content}
                </p>
              ))}
            </div>
            <Field label="Mensagem de teste">
              <textarea
                value={test}
                onChange={(e) => setTest(e.target.value)}
                maxLength={6000}
              />
            </Field>
            <Button
              disabled={busy || !editing || !test.trim()}
              onClick={async () => {
                setBusy(true);
                try {
                  const next = [
                    ...history,
                    { role: "user", content: test },
                  ].slice(-20);
                  const r = await operations("agent.test", {
                    organization_id: org,
                    agent_id: editing,
                    history: next,
                  });
                  setHistory([
                    ...next,
                    {
                      role: "assistant",
                      content: r.handoff
                        ? "Encaminhar para atendimento humano. " + r.reply
                        : r.reply,
                    },
                  ]);
                  setSources(
                    `Fontes: ${r.sources.map((s: { name: string }) => s.name).join(", ") || "Nenhuma informação relevante encontrada"} · Tokens: ${r.usage.input_tokens + r.usage.output_tokens} · USD ${r.usage.estimated_cost.toFixed(6)}`,
                  );
                  setTest("");
                } catch (e) {
                  notifyError(e);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Testar agente
            </Button>
            <p className="muted">{sources}</p>
            <Button
              disabled={busy || !editing}
              onClick={() => void act("publish", editing!)}
            >
              <Play size={16} />
              Publicar versão salva
            </Button>
          </>
        )}
        <div className="wizard-footer">
          <Button
            variant="outline"
            disabled={step === 0}
            onClick={() => setStep(step - 1)}
          >
            Voltar
          </Button>
          <Button
            disabled={busy || name.trim().length < 2}
            onClick={() => void save()}
          >
            {busy ? "Salvando..." : "Salvar rascunho"}
          </Button>
          {step < 6 && (
            <Button onClick={() => setStep(step + 1)}>Continuar</Button>
          )}
        </div>
      </Dialog>
    </>
  );
}
