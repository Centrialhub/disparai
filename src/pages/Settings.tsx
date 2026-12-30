import { BRAND } from "../lib/brand";
import { CompanySettings } from "../components/CompanySettings";
import { useState } from "react";
import {
  CheckCircle2,
  AlertCircle,
  Building2,
  Plus,
  ShieldCheck,
  Database,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import {
  Field,
  PageHead,
  Panel,
  Submit,
  formValues,
  Badge,
} from "../components/common";
import { configured, supabase } from "../lib/supabase";
import { notifyError } from "../lib/data";
export function Settings({
  org,
  onCreated,
}: {
  org: string | null;
  onCreated: (id?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <>
      <PageHead
        eyebrow="SEU ESPAÇO DE TRABALHO"
        title="Configurações"
        description="Uma base segura para conectar sua empresa ao futuro."
      />
      <div className="settings-grid">
        <Panel title="Ambiente e conexão">
          <div className="settings-body">
            <div className="setting-status">
              {configured ? (
                <CheckCircle2 className="green" />
              ) : (
                <AlertCircle className="amber" />
              )}
              <div>
                <b>
                  {configured
                    ? "Supabase configurado no cliente"
                    : "Aguardando seu novo projeto Supabase"}
                </b>
                <p>
                  {configured
                    ? "Autenticação disponível. A aplicação valida as permissões a cada operação."
                    : "O sistema precisa de um projeto independente para persistir seus dados."}
                </p>
              </div>
              <Badge tone={configured ? "green" : "neutral"}>
                {configured ? "Configurado" : "Pendente"}
              </Badge>
            </div>
            {configured ? (
              <p className="muted">
                Seu espaço já está conectado. Crie uma empresa ao lado para
                começar ou selecione uma empresa no menu lateral.
              </p>
            ) : (
              <ol className="instruction-list">
                <li>
                  Crie um novo projeto Supabase exclusivo para o {BRAND.name}.
                </li>
                <li>
                  Aplique as migrations da pasta{" "}
                  <code>supabase/migrations</code>.
                </li>
                <li>
                  Configure <code>VITE_SUPABASE_URL</code> e{" "}
                  <code>VITE_SUPABASE_ANON_KEY</code> no ambiente local e na
                  Vercel.
                </li>
                <li>
                  Publique a Edge Function <code>gateway</code> e configure os
                  segredos no backend.
                </li>
                <li>
                  Configure as URLs de autenticação e confirme o e-mail do seu
                  primeiro usuário.
                </li>
              </ol>
            )}
            <div className="notice">
              <ShieldCheck size={18} />
              <span>
                Não use o banco da CentrialHub. Nunca adicione service role,
                tokens Meta ou API keys ao frontend.
              </span>
            </div>
            <a
              className="text-link"
              href={
                configured
                  ? "https://supabase.com/dashboard/project/benxvkkscvnouuosdtyx"
                  : "https://supabase.com/dashboard/new/_"
              }
              target="_blank"
              rel="noreferrer"
            >
              Abrir Supabase <ExternalLink size={15} />
            </a>
          </div>
        </Panel>
        <Panel title="Empresa">
          <div className="settings-body">
            <div className="setting-status">
              <Building2 />
              <div>
                <b>
                  {org ? "Empresa selecionada" : "Crie seu espaço de trabalho"}
                </b>
                <p>Os dados são isolados por empresa desde o banco.</p>
              </div>
            </div>
            <form
              onSubmit={async (e) => {
                const v = formValues(e);
                setBusy(true);
                try {
                  if (!supabase)
                    throw new Error(
                      "Configure o Supabase e faça login primeiro.",
                    );
                  const { data, error } = await supabase.rpc(
                    "create_organization",
                    {
                      org_name: v.name,
                    },
                  );
                  if (error) throw error;
                  toast.success("Empresa criada.");
                  await onCreated(data);
                } catch (e) {
                  notifyError(e);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label="Nome da empresa">
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={120}
                  placeholder="Como sua empresa se chama?"
                />
              </Field>
              <Submit busy={busy}>
                <Plus size={16} /> Criar empresa
              </Submit>
            </form>
          </div>
        </Panel>
      </div>
      {org && <CompanySettings org={org} />}
      <div className="trust-strip mt">
        <Database size={22} />
        <div>
          <b>Dados reais, sempre</b>
          <p>
            Sem conexão, os indicadores exibem “—”. Dados não são simulados ou
            armazenados como se fossem reais.
          </p>
        </div>
      </div>
    </>
  );
}
