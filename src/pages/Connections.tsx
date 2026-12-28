import { useLocation } from "react-router-dom";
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
import { gateway } from "../lib/supabase";
export function Connections({ org }: { org: string | null }) {
  const { rows, loading, error, refresh } = useRows("connections", org);
  const [meta, setMeta] = useState<Row | null>(null);
  const [direct, setDirect] = useState(false);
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
            <Button disabled={!manage} onClick={() => setDirect(true)}>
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
      {!org && (
        <p className="notice">
          Crie ou selecione sua empresa em Configurações para proteger as
          credenciais e os números dela.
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
                  <dd>{String(r.phone_number_id ?? "Não informado")}</dd>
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
              <Button
                variant="outline"
                onClick={() => {
                  setMeta(r);
                  setDirect(r.provider === "meta");
                }}
              >
                <KeyRound size={15} /> Configurar identificadores Meta
              </Button>
            </section>
          ))}
        </div>
      ) : (
        <section className="panel mt">
          <Empty
            title="Sua empresa mais perto dos clientes"
            description="As credenciais e as instâncias autorizadas são cadastradas pelo administrador no backend. Depois, sincronize os números oficiais."
            icon={<PlugZap size={29} />}
            action={
              <Button
                disabled={!manage}
                variant="outline"
                onClick={() => void testEvolution()}
              >
                <Plus size={16} /> Testar conexão oficial
              </Button>
            }
          />
        </section>
      )}
      <Dialog
        open={!!meta || direct}
        onOpenChange={(o) => {
          if (!o) {
            setMeta(null);
            setDirect(false);
          }
        }}
        title="Acesso à Meta"
        description="Informe os identificadores do número autorizado. O token será consultado exclusivamente no backend."
      >
        <form
          autoComplete="off"
          onSubmit={async (e) => {
            const v = formValues(e);
            setBusy(true);
            try {
              await (direct ? operations : gateway)(
                direct ? "meta.connect" : "meta.configure",
                {
                  organization_id: org,
                  connection_id: meta?.id,
                  name: v.name,
                  phone_number_id: v.phone_number_id,
                  waba_id: v.waba_id,
                },
              );
              toast.success("Acesso Meta validado e salvo.");
              setMeta(null);
              setDirect(false);
              await refresh();
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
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
              defaultValue={String(meta?.phone_number_id ?? "")}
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
          <Submit busy={busy}>Validar e salvar</Submit>
        </form>
      </Dialog>
    </>
  );
}
