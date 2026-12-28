import { useLocation, useSearchParams } from "react-router-dom";
import { OrganizationSetup } from "../components/OrganizationSetup";
import { IntegrationSettings } from "../components/IntegrationSettings";
import { operations, useAdministrator } from "../lib/operations";
import { useEffect, useState } from "react";
import {
  Radio,
  Plus,
  RefreshCw,
  ShieldCheck,
  PlugZap,
  KeyRound,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Dialog } from "../components/ui/dialog";
import {
  Badge,
  Empty,
  Field,
  Loading,
  PageHead,
  Submit,
  formValues,
  statusLabel,
} from "../components/common";
import { useRows, notifyError, type Row } from "../lib/data";
import { gateway, configured } from "../lib/supabase";
export function Connections({
  org,
  onOrganizationCreated,
}: {
  org: string | null;
  onOrganizationCreated: (id?: string) => Promise<void>;
}) {
  const [search, setSearch] = useSearchParams();
  const { rows, loading, error, refresh } = useRows("connections", org);
  const [meta, setMeta] = useState<Row | null>(null);
  const [direct, setDirect] = useState(search.get("connect") === "meta");
  const [formError, setFormError] = useState("");
  const manage = useAdministrator(org);
  const integrations = useLocation().pathname === "/integracoes";
  const [busy, setBusy] = useState(false);
  const [evolutionState, setEvolution] = useState<{
    org: string;
    config: {
      configured?: boolean;
      expected_version?: string;
      read_only?: boolean;
    } | null;
  } | null>(null);
  const evolution = evolutionState?.org === org ? evolutionState?.config : null;
  useEffect(() => {
    let active = true;
    if (org)
      void operations("readiness", { organization_id: org })
        .then((result) => {
          if (active) setEvolution({ org, config: result.evolution ?? null });
        })
        .catch(notifyError);
    return () => {
      active = false;
    };
  }, [org]);
  function clearIntent() {
    setSearch(
      (current) => {
        current.delete("connect");
        return current;
      },
      { replace: true },
    );
  }
  function startMeta() {
    setFormError("");
    if (!org) {
      setSearch(
        (current) => {
          current.set("connect", "meta");
          return current;
        },
        { replace: true },
      );
      document.getElementById("connection-company-name")?.focus();
      return;
    }
    setDirect(true);
  }
  async function testEvolution() {
    setBusy(true);
    try {
      const result = await gateway("evolution.test", { organization_id: org });
      toast.success(`Evolution ${result.version}: autenticação validada.`);
      if (!result.official_count)
        toast.warning(
          "Nenhuma instância WHATSAPP-BUSINESS autorizada. Solicite a configuração de um número oficial ao administrador.",
        );
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  async function sync() {
    setBusy(true);
    try {
      const result = await gateway("evolution.sync", { organization_id: org });
      toast.success(
        `${result.count} instâncias oficiais autorizadas sincronizadas.`,
      );
      if (result.skipped?.length)
        toast.warning(
          `${result.skipped.length} instâncias ignoradas: não utilizam WHATSAPP-BUSINESS.`,
        );
      await refresh();
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead
        eyebrow="WHATSAPP BUSINESS"
        title={integrations ? "Integrações" : "Meus números"}
        description="Conexões oficiais, protegidas e prontas para boas conversas."
        action={
          <div className="actions">
            <Button
              variant="outline"
              disabled={busy || !manage}
              onClick={() => void sync()}
            >
              <RefreshCw size={16} /> Sincronizar
            </Button>
            <Button
              disabled={!configured || busy || (!!org && !manage)}
              onClick={startMeta}
            >
              Conectar Meta Cloud
            </Button>
            <Button
              disabled={!manage || busy}
              onClick={() => void testEvolution()}
            >
              <ShieldCheck size={17} /> Testar Evolution
            </Button>
          </div>
        }
      />
      {integrations && <IntegrationSettings org={org} />}
      {!org && <OrganizationSetup onCreated={onOrganizationCreated} />}
      {org && (
        <p className="notice">
          Cadastre os identificadores do número e valide a conexão depois de
          configurar as credenciais no backend. Nenhuma mensagem é enviada neste
          cadastro.
        </p>
      )}
      <p className="notice">
        Evolution {evolution?.expected_version ?? ""}:{" "}
        {!evolution
          ? "configuração não verificada."
          : evolution.configured
            ? "credenciais cadastradas no backend."
            : "configuração administrativa pendente."}{" "}
        {evolution?.read_only !== false
          ? "Modo de leitura: nenhuma instância será criada ou alterada."
          : ""}
      </p>
      <div className="notice">
        <ShieldCheck size={20} />
        <span>
          Apenas a integração oficial WHATSAPP-BUSINESS. Não são utilizados QR
          Codes nem sessões não oficiais.
        </span>
      </div>
      {error && <p className="notice error">{error}</p>}
      {loading ? (
        <Loading />
      ) : rows.length ? (
        <div className="connection-grid mt">
          {rows.map((r) => (
            <section className="panel connection-card" key={r.id}>
              <div className="connection-card-top">
                <span className="empty-icon">
                  <Radio size={25} />
                </span>
                <Badge tone={r.status === "open" ? "green" : "neutral"}>
                  {r.provider === "meta" && r.status === "open"
                    ? "Credenciais verificadas"
                    : r.status === "unverified"
                      ? "Aguardando validação"
                      : (statusLabel[String(r.status)] ?? String(r.status))}
                </Badge>
              </div>
              <h2>{String(r.name)}</h2>
              <p>{String(r.phone ?? "Número não informado pela API")}</p>
              <dl className="review-list">
                <div>
                  <dt>WABA ID</dt>
                  <dd>{String(r.waba_id ?? "Não informado")}</dd>
                </div>
                <div>
                  <dt>Phone Number ID</dt>
                  <dd>
                    {String(
                      r.phone_number_id ??
                        r.pending_phone_number_id ??
                        "Não informado",
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Instância</dt>
                  <dd>{String(r.instance_name)}</dd>
                </div>
                <div>
                  <dt>Nome comercial</dt>
                  <dd>{String(r.business_name ?? "Não disponibilizado")}</dd>
                </div>
                <div>
                  <dt>Qualidade Meta</dt>
                  <dd>{String(r.quality ?? "Não disponibilizada")}</dd>
                </div>
                <div>
                  <dt>Evolution</dt>
                  <dd>
                    {r.provider === "meta"
                      ? "Meta Cloud direta"
                      : String(r.version ?? "Não verificada")}
                  </dd>
                </div>
              </dl>
              {r.status === "unverified" && (
                <p className="notice">
                  Cadastro salvo. Valide o acesso à Meta e configure o webhook
                  de retorno para concluir a conexão.
                </p>
              )}
              <Button
                disabled={!manage}
                variant="outline"
                onClick={() => {
                  setFormError("");
                  setMeta(r);
                  setDirect(r.provider === "meta");
                }}
              >
                <KeyRound size={15} /> Configurar identificadores Meta
              </Button>
            </section>
          ))}
        </div>
      ) : org ? (
        <section className="panel mt">
          <Empty
            title="Sua empresa mais perto dos clientes"
            description="Cadastre o WABA ID e o Phone Number ID do número oficial. Você pode salvar os identificadores antes de validar a conexão."
            icon={<PlugZap size={29} />}
            action={
              <Button disabled={!manage} variant="outline" onClick={startMeta}>
                <Plus size={16} /> Cadastrar número oficial
              </Button>
            }
          />
        </section>
      ) : null}
      <Dialog
        open={!!org && (!!meta || direct)}
        onOpenChange={(o) => {
          if (!o) {
            setMeta(null);
            setDirect(false);
            setFormError("");
            clearIntent();
          }
        }}
        title="Acesso à Meta"
        description="Salve os identificadores para continuar a configuração. A validação usa as credenciais mantidas exclusivamente no backend."
      >
        <form
          autoComplete="off"
          onSubmit={async (e) => {
            const validate =
              !direct ||
              (e.nativeEvent as SubmitEvent).submitter?.getAttribute(
                "value",
              ) === "validate";
            const v = formValues(e);
            setBusy(true);
            setFormError("");
            try {
              await (direct ? operations : gateway)(
                direct
                  ? validate
                    ? "meta.connect"
                    : "meta.draft"
                  : "meta.configure",
                {
                  organization_id: org,
                  connection_id: meta?.id,
                  name: v.name,
                  phone_number_id: v.phone_number_id,
                  waba_id: v.waba_id,
                },
              );
              toast.success(
                validate
                  ? "Acesso Meta validado e salvo."
                  : "Número cadastrado. Aguardando validação da conexão.",
              );
              setMeta(null);
              setDirect(false);
              clearIntent();
              await refresh();
            } catch (e) {
              setFormError(
                e instanceof Error
                  ? e.message
                  : "Não foi possível concluir. Seus identificadores foram mantidos neste formulário.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          {formError && (
            <p className="notice error" role="alert">
              {formError}
            </p>
          )}
          {direct && (
            <Field label="Nome do número">
              <input
                name="name"
                required
                minLength={2}
                maxLength={120}
                defaultValue={String(meta?.name ?? "")}
              />
            </Field>
          )}
          <Field label="Phone Number ID">
            <input
              name="phone_number_id"
              required
              pattern="[0-9]+"
              defaultValue={String(
                meta?.phone_number_id ?? meta?.pending_phone_number_id ?? "",
              )}
            />
          </Field>
          <Field label="WABA ID">
            <input
              name="waba_id"
              required
              pattern="[0-9]+"
              defaultValue={String(meta?.waba_id ?? "")}
            />
          </Field>
          <div className="actions">
            {direct && <Submit busy={busy || !manage}>Salvar cadastro</Submit>}
            <Button
              type="submit"
              name="operation"
              value="validate"
              disabled={busy || !manage}
              variant={direct ? "outline" : "default"}
            >
              Validar e salvar
            </Button>
          </div>
        </form>
      </Dialog>
    </>
  );
}
