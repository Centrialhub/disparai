import { BRAND } from "../lib/brand";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Panel, Field, Submit } from "./common";
import { Button } from "./ui/button";
import { callRpc } from "../lib/operations";
import { useRows, notifyError } from "../lib/data";
import { supabase } from "../lib/supabase";
export function CompanySettings({ org }: { org: string | null }) {
  const [displayName, setDisplayName] = useState("");
  const { rows: members, refresh } = useRows("organization_members", org);
  const [rate, setRate] = useState(""),
    [currency, setCurrency] = useState("BRL"),
    [admin, setAdmin] = useState(false),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    if (org && supabase) {
      void supabase.auth.getUser().then(({ data }) => {
        if (active)
          setDisplayName(String(data.user?.user_metadata?.display_name ?? ""));
      });
      void supabase
        .rpc("has_role", { org, roles: ["admin"] })
        .then(({ data }) => {
          if (active) setAdmin(data === true);
        });
      void supabase
        .from("organizations")
        .select("settings")
        .eq("id", org)
        .single()
        .then(({ data }) => {
          if (active && data) {
            setRate(String(data.settings?.meta_rate ?? ""));
            setCurrency(String(data.settings?.currency ?? "BRL"));
          }
        });
    }
    return () => {
      active = false;
    };
  }, [org]);
  return (
    <div className="settings-grid">
      <Panel title="Estimativa de custos Meta">
        <form
          className="settings-body"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await callRpc("save_settings", {
                org,
                configuration: {
                  meta_rate: rate === "" ? null : Number(rate),
                  currency,
                },
              });
              toast.success("Tarifas salvas.");
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <p className="muted">
            Informe a tarifa aplicável à sua operação. O sistema não presume
            preços e não substitui a fatura da Meta.
          </p>
          <Field label="Tarifa por mensagem de template">
            <input
              type="number"
              min={0}
              step="0.0001"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
          </Field>
          <Field label="Moeda">
            <select
              value={currency}
              onChange={(e) => setCurrency(e.target.value)}
            >
              <option value="BRL">BRL</option>
              <option value="USD">USD</option>
            </select>
          </Field>
          <Submit busy={busy || !admin}>Salvar tarifas</Submit>
        </form>
      </Panel>
      <Panel title="Equipe e permissões">
        <div className="settings-body">
          <p className="muted">
            Peça à pessoa para cadastrar-se no {BRAND.name}. Depois, adicione
            seu e-mail para conceder acesso somente a esta empresa.
          </p>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const data = new FormData(form);
              setBusy(true);
              try {
                await callRpc("add_member", {
                  org,
                  member_email: data.get("email"),
                  desired: data.get("role"),
                });
                form.reset();
                await refresh();
                toast.success("Membro adicionado.");
              } catch (e) {
                notifyError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Field label="E-mail do membro">
              <input name="email" type="email" required />
            </Field>
            <Field label="Perfil do novo membro">
              <select name="role">
                <option value="attendant">Atendente</option>
                <option value="supervisor">Supervisor</option>
                <option value="admin">Administrador</option>
              </select>
            </Field>
            <Submit busy={busy || !admin}>Adicionar membro</Submit>
          </form>
          {members.map((m) => (
            <div className="setting-status" key={String(m.user_id)}>
              <span>{String(m.user_id).slice(0, 8)}</span>
              <select
                aria-label={"Perfil de " + m.user_id}
                disabled={!admin || busy}
                value={String(m.role)}
                onChange={async (e) => {
                  try {
                    await callRpc("set_member_role", {
                      org,
                      member: m.user_id,
                      desired: e.target.value,
                    });
                    await refresh();
                  } catch (e) {
                    notifyError(e);
                  }
                }}
              >
                <option value="admin">Administrador</option>
                <option value="supervisor">Supervisor</option>
                <option value="attendant">Atendente</option>
              </select>
            </div>
          ))}
        </div>
      </Panel>
      <Panel title="Seu perfil">
        <form
          className="settings-body"
          onSubmit={async (e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            if (!supabase) return;
            setBusy(true);
            try {
              const { error } = await supabase.auth.updateUser({
                data: { display_name: data.get("display_name") },
              });
              if (error) throw error;
              toast.success("Perfil atualizado.");
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nome de exibição">
            <input
              name="display_name"
              required
              maxLength={120}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </Field>
          <Submit busy={busy}>Salvar perfil</Submit>
          <Button
            variant="ghost"
            type="button"
            onClick={async () => {
              if (!supabase) return;
              const { error } = await supabase.auth.signOut();
              if (error) notifyError(error);
            }}
          >
            Sair da conta
          </Button>
        </form>
      </Panel>
    </div>
  );
}
