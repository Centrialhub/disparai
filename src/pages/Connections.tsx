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
  const [open, setOpen] = useState(false);
  const [meta, setMeta] = useState<Row | null>(null);
  const [direct, setDirect] = useState(false);
  const manage = useAdministrator(org);
  const integrations = useLocation().pathname === "/integracoes";
  const [create, setCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [evolution, setEvolution] = useState<{
    origin?: string;
    expected_version?: string;
    read_only?: boolean;
  } | null>(null);
  useEffect(() => {
    let active = true;
    if (org)
      void operations("readiness", { organization_id: org })
        .then((result) => {
          if (active) setEvolution(result.evolution ?? null);
        })
        .catch(notifyError);
    return () => {
      active = false;
    };
  }, [org]);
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
            <Button disabled={!manage} onClick={() => setOpen(true)}>
              <Plus size={17} /> Configurar Evolution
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
        Evolution: versões revisadas 2.3.7 e 2.4.0.{" "}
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
                <KeyRound size={15} /> Configurar acesso Meta
              </Button>
            </section>
          ))}
        </div>
      ) : (
        <section className="panel mt">
          <Empty
            title="Sua empresa mais perto dos clientes"
            description="Configure o acesso à Evolution e informe os nomes exatos das instâncias oficiais autorizadas. Nenhuma instância existente será alterada."
            icon={<PlugZap size={29} />}
            action={
              <Button
                disabled={!manage}
                variant="outline"
                onClick={() => setOpen(true)}
              >
                <Plus size={16} /> Configurar conexão oficial
              </Button>
            }
          />
        </section>
      )}
      <Button
        disabled={!manage || evolution?.read_only !== false}
        variant="ghost"
        className="mt"
        onClick={() => setCreate(true)}
      >
        Cadastrar nova instância oficial <Plus size={15} />
      </Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Conectar à Evolution API"
        description="As credenciais são enviadas à Edge Function e armazenadas criptografadas. O teste é somente de leitura."
      >
        <form
          autoComplete="off"
          onSubmit={async (e) => {
            const v = formValues(e);
            setBusy(true);
            try {
              const result = await gateway("evolution.configure", {
                organization_id: org,
                url: v.url,
                api_key: v.api_key,
                instance_names: v.instances
                  .split(",")
                  .map((s) => s.trim())
                  .filter(Boolean),
              });
              toast.success(
                `API Key validada e salva. Evolution ${result.version}.`,
              );
              if (!result.official_count)
                toast.warning(
                  "As instâncias informadas não são WHATSAPP-BUSINESS. Nenhum número será importado para disparos oficiais.",
                );
              else
                toast.success(
                  `${result.official_count} instâncias oficiais disponíveis. Clique em Sincronizar para importar.`,
                );
              setOpen(false);
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field
            label="URL HTTPS da Evolution"
            hint="A origem deve estar autorizada pelo administrador no backend."
          >
            <input
              type="url"
              name="url"
              defaultValue={evolution?.origin ?? ""}
              placeholder="https://evolution.suaempresa.com.br"
              required
            />
          </Field>
          <Field label="API Key">
            <input
              name="api_key"
              type="password"
              required
              autoComplete="new-password"
            />
          </Field>
          <Field
            label="Instâncias autorizadas"
            hint="Nomes exatos separados por vírgula. Apenas estas instâncias serão sincronizadas."
          >
            <input
              name="instances"
              required
              placeholder="Nome da instância oficial"
            />
          </Field>
          <Submit busy={busy}>Testar e salvar conexão</Submit>
        </form>
      </Dialog>
      <Dialog
        open={!!meta || direct}
        onOpenChange={(o) => {
          if (!o) {
            setMeta(null);
            setDirect(false);
          }
        }}
        title="Acesso à Meta"
        description="Use um token com os escopos necessários para gerenciar os templates da conta empresarial."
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
                  access_token: v.access_token,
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
          <Field label="Access Token da Meta">
            <input
              name="access_token"
              type="password"
              required
              autoComplete="new-password"
            />
          </Field>
          <Field label="Phone Number ID">
            <input name="phone_number_id" required pattern="[0-9]+" />
          </Field>
          <Field label="WABA ID">
            <input name="waba_id" required pattern="[0-9]+" />
          </Field>
          <Submit busy={busy}>Validar e salvar</Submit>
        </form>
      </Dialog>
      <Dialog
        open={create}
        onOpenChange={setCreate}
        title="Nova instância oficial"
        description="O cadastro na Evolution é uma alteração externa e só deve ser executado com autorização explícita."
      >
        <form
          autoComplete="off"
          onSubmit={async (e) => {
            const v = formValues(e);
            if (
              !window.confirm(
                "Autorizar a criação desta nova instância oficial na Evolution? Nenhuma instância existente será alterada.",
              )
            )
              return;
            setBusy(true);
            try {
              await gateway("evolution.create", {
                organization_id: org,
                instance_name: v.instance_name,
                access_token: v.access_token,
                phone_number_id: v.phone_number_id,
                waba_id: v.waba_id,
                confirmed: true,
              });
              toast.success(
                "Nova instância criada. Sincronize para consultar o estado real.",
              );
              setCreate(false);
              await refresh();
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="notice">
            Exige versão instalada validada e nome incluído na lista de
            instâncias autorizadas. Não envia mensagens.
          </p>
          <Field label="Nome da instância">
            <input name="instance_name" required pattern="[a-zA-Z0-9_.-]+" />
          </Field>
          <Field label="Access Token da Meta">
            <input
              name="access_token"
              type="password"
              required
              autoComplete="new-password"
            />
          </Field>
          <Field label="Phone Number ID">
            <input name="phone_number_id" pattern="[0-9]+" required />
          </Field>
          <Field label="WABA ID">
            <input name="waba_id" pattern="[0-9]+" required />
          </Field>
          <Submit busy={busy}>Criar nova instância oficial</Submit>
        </form>
      </Dialog>
    </>
  );
}
