import { BRAND } from "../lib/brand";
import {
  CampaignConsentDialog,
  campaignConsentLabel,
} from "../components/CampaignConsentDialog";
import { CampaignContactForm } from "../components/CampaignContactForm";
import { ListConsentDialog } from "../components/ListConsentDialog";
import { ListContactForm } from "../components/ListContactForm";
import { ImportContacts } from "../components/ImportContacts";
import { useEffect, useRef, useState } from "react";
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
  Upload,
  Pencil,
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
import { Dialog } from "../components/ui/dialog";
import { operations, callRpc, useManager } from "../lib/operations";
import type { Row } from "../lib/data";
export function Campaigns({ org }: { org: string | null }) {
  const { rows, loading, error, refresh } = useRows("campaigns", org);
  const [search, setSearch] = useState("");
  const filtered = rows.filter((r) =>
    String(r.name).toLowerCase().includes(search.toLowerCase()),
  );
  const manage = useManager(org);
  const [enabled, setEnabled] = useState(false);
  const [readinessChecked, setReadinessChecked] = useState(false);
  const [serverManage, setServerManage] = useState<boolean | null>(null);
  const [activationClock, setActivationClock] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setActivationClock(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  const [detail, setDetail] = useState<Row | null>(null);
  const [consentTarget, setConsentTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);
  const [activation, setActivation] = useState<{
    campaign_id: string;
    name: string;
    status: string;
    authorized: number;
    excluded: number;
    total: number;
    scheduled_at: string | null;
  } | null>(null);
  const [activationError, setActivationError] = useState("");
  const [readinessError, setReadinessError] = useState("");
  const [readinessRevision, setReadinessRevision] = useState(0);

  useEffect(() => {
    let live = true;
    setReadinessError("");
    setServerManage(null);
    setEnabled(false);
    setReadinessChecked(false);
    if (org)
      void operations("readiness", { organization_id: org })
        .then((r) => {
          if (live) {
            setReadinessChecked(true);
            setEnabled(
              r.campaigns_enabled === true || r.outbound_enabled === true,
            );
            setServerManage(
              typeof r.can_manage_campaigns === "boolean"
                ? r.can_manage_campaigns
                : null,
            );
          }
        })
        .catch(() => {
          if (live)
            setReadinessError(
              "Não foi possível verificar a liberação de campanhas. Clique em Verificar novamente.",
            );
        });
    return () => {
      live = false;
    };
  }, [org, readinessRevision]);
  async function reviewActivation(id: string) {
    setBusy(true);
    setActivationError("");
    try {
      const data = await operations("campaign.preview_existing", {
        organization_id: org,
        campaign_id: id,
      });
      setActivation(data);
    } catch (e) {
      setActivationError(
        e instanceof Error ? e.message : "Não foi possível revisar a campanha.",
      );
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  async function prepare() {
    if (!activation) return;
    setBusy(true);
    try {
      const r = await operations("campaign.prepare", {
        organization_id: org,
        campaign_id: activation.campaign_id,
        confirmed: true,
        confirmed_count: activation.authorized,
      });
      toast.success(
        r.repeated
          ? "Esta campanha já foi ativada; nenhum envio foi duplicado."
          : `${r.queued} destinatários adicionados à fila.`,
      );
      setActivation(null);
      await refresh();
    } catch (e) {
      setActivationError(
        e instanceof Error ? e.message : "Não foi possível ativar a campanha.",
      );
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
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
      {consentTarget && (
        <CampaignConsentDialog
          org={org}
          campaignId={consentTarget.id}
          name={consentTarget.name}
          onClose={() => setConsentTarget(null)}
          onSaved={async () => {
            await refresh();
            if (activation?.campaign_id === consentTarget.id) {
              const data = await operations("campaign.preview_existing", {
                organization_id: org,
                campaign_id: consentTarget.id,
              });
              setActivation(data);
              setActivationError("");
            }
          }}
        />
      )}
      <Dialog
        open={!!activation}
        onOpenChange={(open) => {
          if (!open && !busy) {
            setActivation(null);
            setActivationError("");
          }
        }}
        title="Ativar campanha salva"
        description={`Esta confirmação acontece dentro do ${BRAND.name}.`}
      >
        {activation && (
          <>
            <p>
              <b>{activation.name}</b>
            </p>
            <p>
              {activation.total} selecionados ·{" "}
              <b>{activation.authorized} autorizados</b> · {activation.excluded}{" "}
              fora do envio.
            </p>
            <p>
              {activation.scheduled_at
                ? `Agendamento: ${new Date(activation.scheduled_at).toLocaleString("pt-BR", { timeZoneName: "short" })}`
                : "A campanha será colocada na fila para envio agora."}
            </p>
            {activation.authorized === 0 && (
              <p className="notice error" role="alert">
                Nenhum contato possui autorização registrada. Use a confirmação
                em lote abaixo se os leads já autorizaram. O rascunho será
                preservado.
              </p>
            )}
            {activation.status === "draft" && (
              <Button
                variant="outline"
                disabled={busy || !(manage || serverManage)}
                onClick={() =>
                  setConsentTarget({
                    id: activation.campaign_id,
                    name: activation.name,
                  })
                }
              >
                {campaignConsentLabel}
              </Button>
            )}
            {activation.status !== "draft" && (
              <p className="notice">
                Esta campanha já não é um rascunho. Atualize a lista para
                consultar o estado atual.
              </p>
            )}
            {!enabled && (
              <p className="notice error" role="alert">
                A liberação de campanhas não pôde ser confirmada. Use Verificar
                novamente e tente de novo.
              </p>
            )}
            {activation.scheduled_at &&
              new Date(activation.scheduled_at).getTime() <=
                activationClock && (
                <p className="notice error" role="alert">
                  O agendamento venceu. Abra Detalhes e ajuste a data ou remova
                  o horário para enviar agora.
                </p>
              )}
            {activationError && (
              <p className="notice error" role="alert">
                {activationError}
              </p>
            )}
            <div className="actions list-edit-actions">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => {
                  setActivation(null);
                  setActivationError("");
                }}
              >
                Voltar sem ativar
              </Button>
              <Button
                disabled={
                  busy ||
                  !enabled ||
                  activation.authorized === 0 ||
                  activation.status !== "draft" ||
                  !!(
                    activation.scheduled_at &&
                    new Date(activation.scheduled_at).getTime() <=
                      activationClock
                  )
                }
                onClick={() => void prepare()}
              >
                {busy
                  ? "Ativando…"
                  : activation.scheduled_at
                    ? "Confirmar ativação agendada"
                    : "Confirmar ativação agora"}
              </Button>
            </div>
          </>
        )}
      </Dialog>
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
      {readinessError && (
        <p className="notice error" role="alert">
          {readinessError}
        </p>
      )}
      {activationError && !activation && (
        <p className="notice error" role="alert">
          {activationError}
        </p>
      )}
      {!manage && serverManage === false && org && (
        <p className="notice">
          A ativação é permitida apenas para administradores e supervisores.
        </p>
      )}
      <Button
        variant="ghost"
        disabled={busy}
        onClick={() => {
          setReadinessRevision((v) => v + 1);
          void refresh();
        }}
      >
        Verificar novamente
      </Button>
      <section className="panel">
        <div className="table-toolbar">
          <div className="tabs-inline">
            <span className="active tab-label">
              Todas as campanhas <span>{org ? rows.length : "—"}</span>
            </span>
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
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => setDetail(r)}
                        >
                          Detalhes
                        </Button>
                        {r.status === "draft" && (
                          <Button
                            size="sm"
                            disabled={!(manage || serverManage) || busy}
                            onClick={() => void reviewActivation(r.id)}
                          >
                            Ativar envio
                          </Button>
                        )}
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
                        {!["completed", "cancelled"].includes(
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
      {readinessChecked && !enabled && (
        <div className="notice error mt" role="alert">
          <ShieldCheck size={18} />
          <span>
            O envio de campanhas está desativado. Peça ao administrador para
            liberar essa função. Você pode continuar salvando rascunhos e
            consultando os resultados.
          </span>
        </div>
      )}
      <Dialog
        open={!!detail}
        onOpenChange={(o) => {
          if (!o) setDetail(null);
        }}
        title={String(detail?.name ?? "Campanha")}
      >
        {detail && (
          <CampaignDetail
            org={org}
            campaign={detail}
            onSaved={async () => {
              setDetail(null);
              await refresh();
            }}
          />
        )}
      </Dialog>
    </>
  );
}
function CampaignDetail({
  org,
  campaign,
  onSaved,
}: {
  org: string | null;
  campaign: Row;
  onSaved: () => Promise<void>;
}) {
  const { rows, refresh: refreshRecipients } = useRows(
    "campaign_recipients",
    org,
  );
  const { rows: jobs } = useRows("message_queue", org);
  const { rows: agents } = useRows("ai_agents", org);
  const manage = useManager(org);
  const [busy, setBusy] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const [campaignConsentOpen, setCampaignConsentOpen] = useState(false);
  const recipients = rows.filter((r) => r.campaign_id === campaign.id);
  const queue = jobs.filter((j) => j.campaign_id === campaign.id);
  const deliveryErrors = [
    ...new Set(
      recipients
        .filter((r) => r.status === "failed" && r.delivery_error_code)
        .map((r) => Number(r.delivery_error_code)),
    ),
  ];
  return (
    <>
      {campaign.status === "draft" && (
        <>
          <Button
            variant="outline"
            disabled={!manage}
            onClick={() => setContactOpen(true)}
          >
            Adicionar número à campanha
          </Button>
          <Button
            variant="outline"
            disabled={!manage}
            onClick={() => setCampaignConsentOpen(true)}
          >
            {campaignConsentLabel}
          </Button>
          {campaignConsentOpen && (
            <CampaignConsentDialog
              org={org}
              campaignId={campaign.id}
              name={String(campaign.name)}
              onClose={() => setCampaignConsentOpen(false)}
              onSaved={refreshRecipients}
            />
          )}
          {contactOpen && (
            <CampaignContactForm
              org={org}
              campaignId={campaign.id}
              campaignName={String(campaign.name)}
              onClose={() => setContactOpen(false)}
              onSaved={refreshRecipients}
            />
          )}
        </>
      )}
      <div className="import-counts">
        {[
          "pending",
          "sent",
          "delivered",
          "read",
          "responded",
          "failed",
          "opted_out",
          "skipped",
        ].map((s) => (
          <Badge key={s}>
            {statusLabel[s] ?? s}:{" "}
            {recipients.filter((r) => r.status === s).length}
          </Badge>
        ))}
      </div>
      <Link
        className="text-link mt"
        to={`/contatos?view=campaigns&audience=${campaign.id}`}
      >
        Ver leads desta campanha <ArrowRight size={14} />
      </Link>
      <p className="notice">
        Envios incertos: {queue.filter((j) => j.status === "uncertain").length}.
        Não são repetidos automaticamente.
      </p>
      {deliveryErrors.map((code) => (
        <p className="notice error mt" role="alert" key={code}>
          Meta {code}:{" "}
          {code === 131042
            ? "A conta WhatsApp Business está com uma pendência de pagamento. Confira a forma de pagamento e o faturamento no Gerenciador de Negócios da Meta."
            : "A Meta não entregou a mensagem. Consulte o código na documentação da Meta e revise a conta ou o destinatário antes de autorizar outro envio."}{" "}
          Esta tentativa não será repetida automaticamente.
        </p>
      ))}
      <Button
        variant="outline"
        disabled={!recipients.length}
        onClick={() =>
          downloadCsv(
            "destinatarios.csv",
            recipients.map((r) => ({
              contato: r.contact_id,
              status: r.status,
              id_externo: r.external_message_id,
              erro_meta: r.delivery_error_code ?? "",
            })),
          )
        }
      >
        Exportar resultados
      </Button>
      {campaign.status === "draft" && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const v = new FormData(e.currentTarget);
            setBusy(true);
            try {
              await callRpc("edit_campaign", {
                org,
                campaign: campaign.id,
                campaign_name: v.get("name"),
                scheduled: v.get("scheduled")
                  ? new Date(String(v.get("scheduled"))).toISOString()
                  : null,
                agent: v.get("agent") || null,
                rate: v.get("rate") ? Number(v.get("rate")) : null,
              });
              toast.success("Rascunho atualizado.");
              await onSaved();
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nome da campanha">
            <input
              name="name"
              defaultValue={String(campaign.name)}
              required
              minLength={3}
              maxLength={120}
            />
          </Field>
          <Field label="Agendamento">
            <input
              name="scheduled"
              type="datetime-local"
              defaultValue={
                campaign.scheduled_at
                  ? new Date(
                      new Date(String(campaign.scheduled_at)).getTime() -
                        new Date().getTimezoneOffset() * 60000,
                    )
                      .toISOString()
                      .slice(0, 16)
                  : ""
              }
            />
          </Field>
          <Field label="Agente para respostas">
            <select name="agent" defaultValue={String(campaign.agent_id ?? "")}>
              <option value="">Sem agente</option>
              {agents
                .filter((a) => a.status === "published")
                .map((a) => (
                  <option key={a.id} value={a.id}>
                    {String(a.name)}
                  </option>
                ))}
            </select>
          </Field>
          <Field label="Tarifa estimada por mensagem">
            <input
              name="rate"
              type="number"
              min={0}
              step="0.0001"
              defaultValue={String(campaign.rate_per_message ?? "")}
            />
          </Field>
          <Button type="submit" disabled={busy || !manage}>
            Salvar alterações
          </Button>
        </form>
      )}
      {["draft", "cancelled"].includes(String(campaign.status)) && (
        <Button
          variant="ghost"
          disabled={busy || !manage}
          onClick={async () => {
            if (
              !confirm(
                "Excluir definitivamente esta campanha e seu histórico associado?",
              )
            )
              return;
            try {
              await callRpc("delete_campaign", { org, campaign: campaign.id });
              await onSaved();
            } catch (e) {
              notifyError(e);
            }
          }}
        >
          Excluir campanha
        </Button>
      )}
    </>
  );
}
type DeliveryConfiguration = {
  campaign_name: string;
  connection: string;
  template: string;
  contacts: string[];
  variables_data: Record<string, string>;
  scheduled: string | null;
  agent: string | null;
  audience_list: string | null;
};
type DeliveryResult = {
  campaign_id: string;
  queued: number;
  excluded: number;
  status: string;
  scheduled_at: string | null;
  mode: "now" | "schedule";
};
export function CampaignWizard({ org }: { org: string | null }) {
  const canEditList = useManager(org);
  const [step, setStep] = useState(0);
  const [name, setName] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [connection, setConnection] = useState("");
  const [template, setTemplate] = useState("");
  const [agent, setAgent] = useState("");
  const { rows: agents } = useRows("ai_agents", org);
  const [scheduled, setScheduled] = useState("");
  const [variables, setVariables] = useState<Record<string, string>>({});
  const [mediaBusy, setMediaBusy] = useState(false),
    [mediaError, setMediaError] = useState(""),
    [mediaPreview, setMediaPreview] = useState("");
  const mediaRequest = useRef(0);
  useEffect(
    () => () => {
      mediaRequest.current++;
    },
    [],
  );
  useEffect(
    () => () => {
      if (mediaPreview.startsWith("blob:")) URL.revokeObjectURL(mediaPreview);
    },
    [mediaPreview],
  );
  function clearMedia() {
    mediaRequest.current++;
    setMediaBusy(false);
    setMediaError("");
    setMediaPreview("");
  }
  async function uploadImage(file: File) {
    const request = ++mediaRequest.current;
    setMediaError("");
    setVariables((previous) => {
      const next = { ...previous };
      delete next.HEADER_MEDIA_ASSET;
      return next;
    });
    if (
      !["image/jpeg", "image/png"].includes(file.type) ||
      file.size < 1 ||
      file.size > 5 * 1024 * 1024
    ) {
      setMediaError("Selecione uma imagem JPEG ou PNG de até 5 MB.");
      return;
    }
    if (!supabase || !org || !connection) {
      setMediaError("Selecione primeiro o número oficial.");
      return;
    }
    setMediaBusy(true);
    setMediaPreview(URL.createObjectURL(file));
    try {
      const path = `${org}/campaigns/${crypto.randomUUID()}.${file.type === "image/png" ? "png" : "jpg"}`;
      const { error } = await supabase.storage
        .from("media")
        .upload(path, file, { contentType: file.type, upsert: false });
      if (error)
        throw new Error(
          "Não foi possível armazenar a imagem. Selecione o arquivo novamente.",
        );
      const ready = await operations("media.prepare", {
        organization_id: org,
        connection_id: connection,
        storage_path: path,
      });
      if (request !== mediaRequest.current) return;
      setVariables((previous) => ({
        ...previous,
        HEADER_MEDIA_ASSET: ready.asset_id,
      }));
      setMediaPreview(ready.preview_url);
      toast.success("Imagem preparada para envio oficial.");
    } catch (e) {
      if (request === mediaRequest.current)
        setMediaError(
          e instanceof Error ? e.message : "Falha ao preparar imagem.",
        );
    } finally {
      if (request === mediaRequest.current) setMediaBusy(false);
    }
  }
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [savedCampaign, setSavedCampaign] = useState("");
  const [sendReady, setSendReady] = useState<boolean | null>(null);
  const [actionError, setActionError] = useState("");
  const [deliveryResult, setDeliveryResult] = useState<DeliveryResult | null>(
    null,
  );
  const [confirmation, setConfirmation] = useState<{
    mode: "now" | "schedule";
    configuration: DeliveryConfiguration;
    summary: { authorized: number; excluded: number; total: number };
  } | null>(null);
  const submission = useRef({ signature: "", id: crypto.randomUUID() });
  useEffect(() => {
    let active = true;
    setSendReady(null);
    if (org)
      void operations("readiness", { organization_id: org })
        .then((r) => {
          if (active)
            setSendReady(
              r.campaigns_enabled === true || r.outbound_enabled === true,
            );
        })
        .catch(() => {
          if (active) {
            setSendReady(false);
            setActionError(
              "Não foi possível verificar a liberação de campanhas. Atualize a página.",
            );
          }
        });
    return () => {
      active = false;
    };
  }, [org]);

  const [tariff, setTariff] = useState<{
    rate: number | null;
    currency: string;
  }>({ rate: null, currency: "BRL" });
  useEffect(() => {
    let active = true;
    if (org && supabase)
      void supabase
        .from("organizations")
        .select("settings")
        .eq("id", org)
        .single()
        .then(({ data }) => {
          if (active)
            setTariff({
              rate: data?.settings?.meta_rate ?? null,
              currency: data?.settings?.currency ?? "BRL",
            });
        });
    return () => {
      active = false;
    };
  }, [org]);
  const navigate = useNavigate();
  const { rows: savedContacts, refresh: refreshContacts } = useRows(
    "contacts",
    org,
  );
  const [importOpen, setImportOpen] = useState(false);
  const [audienceId, setAudienceId] = useState("");
  const [mergeOpen, setMergeOpen] = useState(false);
  const [listConsentOpen, setListConsentOpen] = useState(false);
  const [consentSelection, setConsentSelection] = useState<string[] | null>(
    null,
  );
  const [manualOpen, setManualOpen] = useState(false);
  const [editContact, setEditContact] = useState<Row | null>(null);
  const [audienceContacts, setAudienceContacts] = useState<Row[]>([]);
  const [baseBusy, setBaseBusy] = useState(false);
  const audienceRequest = useRef(0);
  useEffect(() => {
    audienceRequest.current++;
    setAudienceId("");
    setAudienceContacts([]);
    setSelected([]);
    setBaseBusy(false);
  }, [org]);
  const contacts = audienceId ? audienceContacts : savedContacts;
  async function loadAudience(id: string, preserve = false) {
    const previousKnown = new Set(audienceContacts.map((c) => c.id));
    const previousSelected = new Set(selected);
    const request = ++audienceRequest.current;
    if (!preserve) {
      setSelected([]);
      setAudienceId("");
      setAudienceContacts([]);
    }
    if (!id) {
      setBaseBusy(false);
      return;
    }
    setBaseBusy(true);
    try {
      const rows = await callRpc("campaign_list_contacts", {
        org,
        list_id: id,
      });
      if (request !== audienceRequest.current) return;
      setAudienceContacts(rows ?? []);
      setAudienceId(id);
      setSelected(
        (rows ?? [])
          .filter(
            (r: Row) =>
              !preserve ||
              previousSelected.has(r.id) ||
              !previousKnown.has(r.id),
          )
          .map((r: Row) => r.id),
      );
    } finally {
      if (request === audienceRequest.current) setBaseBusy(false);
    }
  }
  const { rows: consents, refresh: refreshConsents } = useRows(
    "contact_consents",
    org,
  );
  const { rows: lists, refresh: refreshLists } = useRows("contact_lists", org);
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
    format?: string;
    buttons?: { type: string; url?: string }[];
  }[];
  const headerFormat = components.find((c) => c.type === "HEADER")?.format;
  const needsImage = headerFormat === "IMAGE";
  const unsupportedMedia =
    !!headerFormat && !["TEXT", "IMAGE"].includes(headerFormat);
  const body =
    components.find((c) => c.type === "BODY")?.text ??
    "Seu template aprovado aparecerá aqui.";
  const placeholders = [
    ...new Set(
      components.flatMap((c) =>
        c.type === "BODY" || c.type === "HEADER"
          ? [...String(c.text ?? "").matchAll(/\{\{(\d+)\}\}/g)].map((m) =>
              c.type === "BODY" ? m[1] : `HEADER_${m[1]}`,
            )
          : c.type === "BUTTONS"
            ? (c.buttons ?? []).flatMap((b, i) =>
                b.type === "URL" && b.url?.includes("{{")
                  ? [`BUTTON_${i}`]
                  : [],
              )
            : [],
      ),
    ),
  ];
  const preview = body.replace(
    /\{\{(\d+)\}\}/g,
    (_, n) => variables[n] || `{{${n}}}`,
  );
  const permitted = selected.filter((id) =>
    audienceId
      ? audienceContacts.some((c) => c.id === id && c.authorized === true)
      : consents.some((c) => c.contact_id === id && !c.revoked_at) &&
        !optOuts.some((o) => o.contact_id === id),
  );
  const nextAllowed =
    step === 0
      ? name.trim().length >= 3 && selected.length > 0 && !baseBusy
      : step === 1
        ? !!current &&
          !unsupportedMedia &&
          !mediaBusy &&
          (!needsImage || !!variables.HEADER_MEDIA_ASSET) &&
          placeholders.every((k) => variables[k]?.trim())
        : true;
  function deliveryConfiguration(
    mode: "now" | "schedule",
  ): DeliveryConfiguration {
    return {
      campaign_name: name.trim(),
      connection,
      template,
      contacts: [...selected],
      variables_data: { ...variables },
      scheduled:
        mode === "schedule" && scheduled
          ? new Date(scheduled).toISOString()
          : null,
      agent: agent || null,
      audience_list: audienceId || null,
    };
  }
  async function reviewDelivery(mode: "now" | "schedule") {
    setActionError("");
    if (
      mode === "schedule" &&
      (!scheduled ||
        !Number.isFinite(new Date(scheduled).getTime()) ||
        new Date(scheduled).getTime() <= Date.now())
    ) {
      setActionError("Escolha uma data e um horário futuros para agendar.");
      return;
    }
    setBusy(true);
    try {
      const configuration = deliveryConfiguration(mode);
      const summary = await operations("campaign.preview", {
        organization_id: org,
        contacts: configuration.contacts,
      });
      setConfirmation({ mode, configuration, summary });
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Não foi possível revisar o envio.";
      setActionError(message);
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  async function confirmDelivery() {
    if (!confirmation) return;
    const snapshot = confirmation;
    const signature = JSON.stringify({
      mode: snapshot.mode,
      configuration: snapshot.configuration,
    });
    if (submission.current.signature !== signature)
      submission.current = { signature, id: crypto.randomUUID() };
    setBusy(true);
    setActionError("");
    try {
      const result = (await operations("campaign.submit", {
        organization_id: org,
        request_id: submission.current.id,
        delivery_mode: snapshot.mode,
        configuration: snapshot.configuration,
        confirmed: true,
        confirmed_count: snapshot.summary.authorized,
      })) as DeliveryResult;
      setDeliveryResult(result);
      setSaved(false);
      setSavedCampaign(result.campaign_id);
      setConfirmation(null);
      setStep(4);
      toast.success(
        result.mode === "schedule"
          ? "Campanha agendada."
          : "Campanha adicionada à fila de envio.",
      );
    } catch (e) {
      const message =
        e instanceof Error
          ? e.message
          : "Não foi possível confirmar a campanha. Confira o estado antes de repetir.";
      setActionError(message);
      setConfirmation(null);
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    setActionError("");
    setBusy(true);
    try {
      if (!supabase || !org)
        throw new Error(
          "Conecte seu novo projeto Supabase para salvar a campanha.",
        );
      if (scheduled && new Date(scheduled) <= new Date())
        throw new Error("O agendamento deve ser futuro.");
      const { data, error } = await supabase.rpc("save_campaign", {
        org,
        campaign_name: name,
        audience_list: audienceId || null,
        connection,
        template,
        contacts: selected,
        agent: agent || null,
        variables_data: variables,
        scheduled: scheduled ? new Date(scheduled).toISOString() : null,
      });
      if (error) throw error;
      setSavedCampaign(String(data));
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
      <Dialog
        open={!!confirmation}
        onOpenChange={(open) => {
          if (!open && !busy) setConfirmation(null);
        }}
        title={
          confirmation?.mode === "schedule"
            ? "Confirmar agendamento"
            : "Confirmar envio agora"
        }
        description="Confira os destinatários antes de autorizar esta campanha."
      >
        {confirmation && (
          <>
            <p>
              <b>{confirmation.summary.authorized} contatos autorizados</b>{" "}
              receberão a campanha. {confirmation.summary.excluded} ficarão de
              fora por falta de autorização ou descadastro.
            </p>
            <p>
              <b>Campanha:</b> {confirmation.configuration.campaign_name}
            </p>
            {confirmation.mode === "schedule" && (
              <p>
                <b>Horário:</b>{" "}
                {new Date(confirmation.configuration.scheduled!).toLocaleString(
                  "pt-BR",
                  { timeZoneName: "short" },
                )}
              </p>
            )}
            <Button
              variant="outline"
              disabled={!canEditList || busy}
              onClick={() => {
                setConfirmation(null);
                setConsentSelection([...selected]);
              }}
            >
              {campaignConsentLabel}
            </Button>
            {confirmation.summary.authorized === 0 && (
              <p className="notice error" role="alert">
                Nenhum destinatário autorizado. Registre o consentimento dos
                contatos para enviar, ou salve a campanha como rascunho.
              </p>
            )}
            <p className="muted">
              O envio depende da aceitação da Meta. Entrar na fila não confirma
              entrega. Não há repetição automática de envios com resultado
              incerto.
            </p>
            <div className="actions list-edit-actions">
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setConfirmation(null)}
              >
                Voltar à revisão
              </Button>
              <Button
                disabled={busy || confirmation.summary.authorized === 0}
                onClick={() => void confirmDelivery()}
              >
                {busy
                  ? "Confirmando…"
                  : confirmation.mode === "schedule"
                    ? "Confirmar agendamento"
                    : "Confirmar envio agora"}
              </Button>
            </div>
          </>
        )}
      </Dialog>
      {consentSelection && (
        <CampaignConsentDialog
          org={org}
          contacts={consentSelection}
          name={name}
          onClose={() => setConsentSelection(null)}
          onSaved={async () => {
            await refreshConsents();
            if (audienceId) await loadAudience(audienceId, true);
            setConfirmation(null);
          }}
        />
      )}
      <ImportContacts
        key={org}
        open={importOpen}
        onOpenChange={setImportOpen}
        org={org}
        existing={savedContacts.map((c) => String(c.phone))}
        initialName={name.trim() ? `Base · ${name.trim()}` : ""}
        onSaved={async (result) => {
          await Promise.all([refreshContacts(), refreshLists()]);
          await loadAudience(result.list_id);
        }}
      />
      {audienceId && (
        <>
          {listConsentOpen && (
            <ListConsentDialog
              org={org}
              listId={audienceId}
              listName={String(
                lists.find((l) => l.id === audienceId)?.name ??
                  "Lista selecionada",
              )}
              onClose={() => setListConsentOpen(false)}
              onSaved={async () => {
                await loadAudience(audienceId, true);
              }}
            />
          )}
          <ImportContacts
            key={`merge:${audienceId}`}
            open={mergeOpen}
            onOpenChange={setMergeOpen}
            org={org}
            existing={savedContacts.map((c) => String(c.phone))}
            targetList={{
              id: audienceId,
              name: String(
                lists.find((l) => l.id === audienceId)?.name ??
                  "Lista selecionada",
              ),
            }}
            onSaved={async () => {
              await Promise.all([refreshContacts(), refreshLists()]);
              await loadAudience(audienceId, true);
            }}
          />
          <ListContactForm
            org={org}
            listId={audienceId}
            contact={editContact}
            open={manualOpen}
            onOpenChange={setManualOpen}
            onSaved={async () => {
              await refreshContacts();
              await loadAudience(audienceId, true);
            }}
          />
        </>
      )}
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
              <div className="notice mt">
                <Upload size={22} />
                <div>
                  <b>Importe a base desta campanha</b>
                  <p>
                    Envie sua planilha CSV ou XLSX. Ela ficará salva como uma
                    lista separada em Contatos.
                  </p>
                  <Button
                    variant="outline"
                    disabled={!org || baseBusy}
                    onClick={() => setImportOpen(true)}
                  >
                    Importar lista para esta campanha
                  </Button>
                </div>
              </div>
              <Field label="Base de leads da campanha">
                <select
                  value={audienceId}
                  disabled={baseBusy}
                  onChange={(e) =>
                    void loadAudience(e.target.value).catch(notifyError)
                  }
                >
                  <option value="">
                    Selecionar contatos salvos individualmente
                  </option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {String(l.name)}
                    </option>
                  ))}
                </select>
              </Field>
              {baseBusy && <Loading />}
              {audienceId && (
                <p className="notice">
                  Base selecionada:{" "}
                  {String(
                    lists.find((l) => l.id === audienceId)?.name ??
                      "lista importada",
                  )}
                  . Você está vendo somente os leads desta lista. Desmarque quem
                  não deve participar.
                </p>
              )}
              {audienceId && (
                <div className="actions list-edit-actions mt">
                  <Button
                    variant="outline"
                    disabled={baseBusy || !canEditList}
                    onClick={() => {
                      setEditContact(null);
                      setManualOpen(true);
                    }}
                  >
                    <Plus size={16} />
                    Adicionar contato à lista
                  </Button>
                  <Button
                    variant="outline"
                    disabled={baseBusy || !canEditList}
                    onClick={() => setMergeOpen(true)}
                  >
                    <Upload size={16} />
                    Importar atualização
                  </Button>
                  <Button
                    variant="outline"
                    disabled={!canEditList || baseBusy}
                    onClick={() => setListConsentOpen(true)}
                  >
                    Confirmar autorizações da lista
                  </Button>
                </div>
              )}
              <div className="panel-head">
                <h3>
                  {audienceId ? "Leads da base selecionada" : "Contatos salvos"}
                </h3>
                <Link to="/contatos" className="text-link">
                  Cadastrar ou importar <ArrowRight size={14} />
                </Link>
              </div>
              {contacts.length ? (
                <div className="recipient-list">
                  {contacts.map((c) => (
                    <div className="recipient-row" key={c.id}>
                      <label>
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
                      {audienceId && (
                        <Button
                          size="icon"
                          variant="ghost"
                          disabled={!canEditList || baseBusy}
                          aria-label={`Editar nome de ${String(c.name)}`}
                          onClick={() => {
                            setEditContact(c);
                            setManualOpen(true);
                          }}
                        >
                          <Pencil size={15} />
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <Empty
                  title="Sua base ainda está vazia"
                  description="Adicione ou importe contatos na área de Contatos."
                />
              )}
              {!!selected.length && (
                <Button
                  variant="outline"
                  disabled={!canEditList || baseBusy}
                  onClick={() => setConsentSelection([...selected])}
                >
                  {campaignConsentLabel}
                </Button>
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
                    setVariables({});
                    clearMedia();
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
                    clearMedia();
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
              {needsImage && (
                <>
                  <Field
                    label="Imagem do cabeçalho"
                    hint="JPEG ou PNG, até 5 MB. A imagem fica em armazenamento privado e é preparada na Meta."
                  >
                    <input
                      type="file"
                      accept="image/jpeg,image/png"
                      disabled={mediaBusy || !connection}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = "";
                        if (file) void uploadImage(file);
                      }}
                    />
                  </Field>
                  {mediaBusy && (
                    <p className="notice" role="status">
                      Preparando imagem na Meta…
                    </p>
                  )}
                  {mediaError && (
                    <p className="notice error" role="alert">
                      {mediaError}
                    </p>
                  )}
                  {!!variables.HEADER_MEDIA_ASSET && !mediaBusy && (
                    <p className="notice">Imagem pronta para esta campanha.</p>
                  )}
                </>
              )}
              {unsupportedMedia && (
                <p className="notice error">
                  Este formato de cabeçalho ainda não está disponível no
                  assistente. Selecione um template de texto ou imagem.
                </p>
              )}
              <Field label="Agente para atender respostas">
                <select
                  value={agent}
                  onChange={(e) => setAgent(e.target.value)}
                >
                  <option value="">Atendimento humano</option>
                  {agents
                    .filter((a) => a.status === "published")
                    .map((a) => (
                      <option key={a.id} value={a.id}>
                        {String(a.name)}
                      </option>
                    ))}
                </select>
              </Field>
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
                  <dt>Base de leads</dt>
                  <dd>
                    {audienceId
                      ? String(
                          lists.find((l) => l.id === audienceId)?.name ??
                            "Lista importada",
                        )
                      : "Contatos selecionados individualmente"}
                  </dd>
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
                  <dd>
                    {tariff.rate === null
                      ? "Indisponível · tarifa não configurada"
                      : `${tariff.currency} ${(tariff.rate * permitted.length).toFixed(4)} · estimativa`}
                  </dd>
                </div>
                <div>
                  <dt>Agente de IA</dt>
                  <dd>
                    {String(
                      agents.find((a) => a.id === agent)?.name ??
                        "Sem agente vinculado",
                    )}
                  </dd>
                </div>
              </dl>
              <p className="notice">
                Para um teste controlado, salve uma campanha com um único
                contato autorizado e ative-a somente depois de homologar a
                integração.
              </p>
            </>
          )}
          {step === 3 && (
            <>
              <h2>Como deseja enviar esta campanha?</h2>
              <p className="muted">
                Envie agora, escolha um horário ou guarde o rascunho para
                continuar depois.
              </p>
              {actionError && (
                <p className="notice error" role="alert">
                  {actionError}
                </p>
              )}
              <Field label="Data e horário do envio">
                <input
                  type="datetime-local"
                  value={scheduled}
                  onChange={(e) => setScheduled(e.target.value)}
                  disabled={busy}
                />
              </Field>
              <p className="muted">
                Horário local:{" "}
                {Intl.DateTimeFormat().resolvedOptions().timeZone}. O
                agendamento será convertido para o horário do servidor.
              </p>
              {sendReady !== true && (
                <p className="notice">
                  {sendReady === null
                    ? "Verificando a disponibilidade de envio…"
                    : "O envio de campanhas aguarda liberação administrativa. Você pode salvar o rascunho."}
                </p>
              )}
              <div className="campaign-delivery-actions">
                <Button
                  disabled={busy || !org || !canEditList || sendReady !== true}
                  onClick={() => void reviewDelivery("now")}
                >
                  <Send size={16} />
                  Enviar agora
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || !org || !canEditList || sendReady !== true}
                  onClick={() => void reviewDelivery("schedule")}
                >
                  <Clock size={16} />
                  Agendar envio
                </Button>
                <Button
                  variant="outline"
                  disabled={busy || !org}
                  onClick={() => void save()}
                >
                  {busy ? "Aguarde…" : "Salvar campanha como rascunho"}
                </Button>
              </div>
              <p className="notice">
                Enviar agora e agendar exigem confirmação. Somente contatos com
                autorização registrada entram na fila. Salvar como rascunho não
                inicia envios.
              </p>
            </>
          )}
          {step === 4 && (
            <Empty
              title={
                deliveryResult
                  ? deliveryResult.status === "scheduled"
                    ? "Campanha agendada"
                    : "Campanha na fila de envio"
                  : saved
                    ? "Rascunho salvo com sucesso"
                    : "Nenhum envio realizado"
              }
              description={
                deliveryResult
                  ? `${deliveryResult.queued} destinatários na fila e ${deliveryResult.excluded} fora do envio.${deliveryResult.scheduled_at ? ` Agendada para ${new Date(deliveryResult.scheduled_at).toLocaleString("pt-BR")}.` : ""} A entrega será atualizada pelos retornos da Meta.`
                  : "Rascunho salvo para revisão. Nenhuma mensagem foi enviada."
              }
              icon={<Check size={28} />}
              action={
                <div className="actions">
                  <Button onClick={() => navigate("/campanhas")}>
                    Ver campanhas
                  </Button>
                  {savedCampaign && (
                    <Button
                      variant="outline"
                      onClick={() =>
                        navigate(
                          `/contatos?view=campaigns&audience=${savedCampaign}`,
                        )
                      }
                    >
                      Ver leads da campanha
                    </Button>
                  )}
                </div>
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
                {needsImage && mediaPreview && (
                  <img
                    className="template-header-image"
                    src={mediaPreview}
                    alt="Prévia da imagem do template"
                  />
                )}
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
