import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Panel, Field, Submit } from "./common";
import { operations, useAdministrator } from "../lib/operations";
import { notifyError } from "../lib/data";
type Readiness = {
  outbound_enabled: boolean;
  graph_version_configured: boolean;
  webhook_configured: boolean;
  openai_configured: boolean;
  webhook_url: string;
};
export function IntegrationSettings({ org }: { org: string | null }) {
  const [ready, setReady] = useState<Readiness | null>(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const manage = useAdministrator(org);
  async function refresh() {
    if (!org) return;
    try {
      setReady(await operations("readiness", { organization_id: org }));
      setError("");
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : "Não foi possível verificar integrações.",
      );
    }
  }
  useEffect(() => {
    let active = true;
    if (org)
      void operations("readiness", { organization_id: org })
        .then((r) => {
          if (active) setReady(r);
        })
        .catch((e) => {
          if (active) setError(e.message);
        });
    return () => {
      active = false;
    };
  }, [org]);
  return (
    <>
      <Panel title="Prontidão da operação">
        <div className="settings-body">
          {error && <p className="notice error">{error}</p>}
          <p>
            Envios oficiais:{" "}
            <b>
              {ready?.outbound_enabled
                ? "Habilitados no backend"
                : "Bloqueados no backend"}
            </b>
          </p>
          <p>
            Aplicativo Meta / webhook:{" "}
            <b>{ready?.webhook_configured ? "Configurado" : "Pendente"}</b>
          </p>
          <p>
            Versão Graph:{" "}
            <b>
              {ready?.graph_version_configured ? "Configurada" : "Pendente"}
            </b>
          </p>
          <p>
            OpenAI:{" "}
            <b>{ready?.openai_configured ? "Chave cadastrada" : "Pendente"}</b>
          </p>
          <p className="notice">
            Depois de configurar os números e o aplicativo Meta, o administrador
            da implantação deve autorizar OUTBOUND_ENABLED=true e manter o
            agendador ativo. Esse bloqueio impede envios durante a auditoria.
            Configurar uma chave não confirma saldo, aprovação de template ou
            registro do número.
          </p>
          <Field label="URL do webhook Meta">
            <input
              readOnly
              value={ready?.webhook_url ?? ""}
              onFocus={(e) => e.currentTarget.select()}
            />
          </Field>
          <small>
            Use um aplicativo Meta dedicado ao DisparAI e assine o campo
            messages. Não substitua callbacks usados pela CentrialHub ou
            Evolution. Use o mesmo token de verificação cadastrado abaixo.
          </small>
        </div>
      </Panel>
      <div className="settings-grid">
        <Panel title="Aplicativo Meta e webhook">
          <form
            className="settings-body"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const v = new FormData(form);
              setBusy(true);
              try {
                await operations("meta.app.configure", {
                  organization_id: org,
                  app_secret: v.get("app_secret"),
                  verify_token: v.get("verify_token"),
                  graph_version: v.get("graph_version"),
                });
                form.reset();
                await refresh();
                toast.success("Aplicativo Meta configurado.");
              } catch (e) {
                notifyError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="App Secret da Meta">
              <input
                name="app_secret"
                type="password"
                required
                minLength={10}
                autoComplete="new-password"
              />
            </Field>
            <Field label="Token de verificação do webhook">
              <input
                name="verify_token"
                type="password"
                required
                minLength={16}
                maxLength={512}
                autoComplete="new-password"
              />
            </Field>
            <Field label="Versão Graph ativa no aplicativo (ex.: vXX.0)">
              <input
                name="graph_version"
                pattern="v[0-9]+\.0"
                required
                placeholder="Consulte o painel Meta"
              />
            </Field>
            <Submit busy={busy || !manage}>Salvar aplicativo Meta</Submit>
          </form>
        </Panel>
        <Panel title="Provedor de IA · OpenAI">
          <form
            className="settings-body"
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const v = new FormData(form);
              setBusy(true);
              try {
                await operations("openai.configure", {
                  organization_id: org,
                  api_key: v.get("api_key"),
                });
                form.reset();
                await refresh();
                toast.success("Chave OpenAI armazenada no backend.");
              } catch (e) {
                notifyError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            <p className="muted">
              A chave é criptografada no backend e nunca volta para este
              formulário. Configure modelo, tarifas e orçamento em cada agente.
            </p>
            <Field label="API Key OpenAI">
              <input
                name="api_key"
                type="password"
                minLength={10}
                required
                autoComplete="new-password"
              />
            </Field>
            <Submit busy={busy || !manage}>Salvar chave OpenAI</Submit>
          </form>
        </Panel>
      </div>
    </>
  );
}
