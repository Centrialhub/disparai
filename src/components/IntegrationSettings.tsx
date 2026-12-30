import { BRAND } from "../lib/brand";
import { useEffect, useState } from "react";
import { Panel, Field } from "./common";
import { Button } from "./ui/button";
import { operations } from "../lib/operations";
type Readiness = {
  outbound_enabled: boolean;
  graph_version_configured: boolean;
  webhook_configured: boolean;
  openai_configured: boolean;
  webhook_url: string;
};
export function IntegrationSettings({ org }: { org: string | null }) {
  const [state, setState] = useState<{
    org: string | null;
    ready: Readiness | null;
    error: string;
    busy: boolean;
  }>({ org: null, ready: null, error: "", busy: false });
  const ready = state.org === org ? state.ready : null;
  async function refresh() {
    if (!org) return;
    setState((previous) => ({ ...previous, org, busy: true, error: "" }));
    try {
      const result = await operations("readiness", { organization_id: org });
      setState({ org, ready: result, error: "", busy: false });
    } catch (e) {
      setState({
        org,
        ready: null,
        error:
          e instanceof Error
            ? e.message
            : "Não foi possível verificar integrações.",
        busy: false,
      });
    }
  }
  useEffect(() => {
    let active = true;
    if (org)
      void operations("readiness", { organization_id: org })
        .then((result) => {
          if (active) setState({ org, ready: result, error: "", busy: false });
        })
        .catch((e) => {
          if (active)
            setState({ org, ready: null, error: e.message, busy: false });
        });
    return () => {
      active = false;
    };
  }, [org]);
  const status = (value: boolean | undefined, configured = "Configurado") =>
    !ready ? "Não verificado" : value ? configured : "Pendente no backend";
  return (
    <>
      <Panel title="Prontidão da operação">
        <div className="settings-body">
          {state.org === org && state.error && (
            <p className="notice error">{state.error}</p>
          )}
          <p>
            Envios oficiais:{" "}
            <b>
              {!ready
                ? "Não verificado"
                : ready.outbound_enabled
                  ? "Habilitados no backend"
                  : "Bloqueados no backend"}
            </b>
          </p>
          <p>
            Aplicativo Meta / webhook:{" "}
            <b>{status(ready?.webhook_configured)}</b>
          </p>
          <p>
            Versão Graph:{" "}
            <b>{status(ready?.graph_version_configured, "Configurada")}</b>
          </p>
          <p>
            OpenAI: <b>{status(ready?.openai_configured, "Configurado")}</b>
          </p>
          <p className="notice">
            As chaves e os tokens são cadastrados exclusivamente pelo
            administrador no backend, separados por empresa. Este painel não
            recebe nem exibe credenciais.
          </p>
          <Button
            variant="outline"
            disabled={!org || state.busy}
            onClick={() => void refresh()}
          >
            {state.busy ? "Verificando…" : "Verificar configuração"}
          </Button>
          <Field label="URL do webhook Meta">
            <input
              readOnly
              value={ready?.webhook_url ?? ""}
              onFocus={(e) => e.currentTarget.select()}
            />
          </Field>
          <small>
            Use um aplicativo Meta dedicado ao {BRAND.name} e assine o campo
            messages. Preserve os callbacks utilizados pela CentrialHub e pela
            Evolution.
          </small>
        </div>
      </Panel>
      <div className="settings-grid">
        <Panel title="Aplicativo Meta e webhook">
          <div className="settings-body">
            <p>
              Token de acesso, App Secret, token de verificação e versão Graph
              são configurados no backend. Em Meus números, informe apenas WABA
              ID e Phone Number ID.
            </p>
            <p className="muted">
              Cadastrar credenciais não autoriza disparos e não confirma
              aprovação de templates ou registro do número.
            </p>
          </div>
        </Panel>
        <Panel title="Provedor de IA · OpenAI">
          <div className="settings-body">
            <p>
              A chave é mantida exclusivamente no backend. Modelo, personalidade
              e orçamento continuam disponíveis na configuração de cada agente.
            </p>
          </div>
        </Panel>
      </div>
    </>
  );
}
