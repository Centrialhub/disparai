import { useRef, useState } from "react";
import { toast } from "sonner";
import { Building2, RefreshCw } from "lucide-react";
import { supabase } from "../lib/supabase";
import { Field, Submit } from "./common";
import { Button } from "./ui/button";
export function OrganizationSetup({
  onCreated,
}: {
  onCreated: (id?: string) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [created, setCreated] = useState<string | null>(null);
  const locked = useRef(false);
  async function select(id?: string) {
    setBusy(true);
    setError("");
    try {
      await onCreated(id);
    } catch {
      setError(
        "Não foi possível selecionar a empresa. Tente atualizar a lista.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel mt" aria-labelledby="organization-setup-title">
      <div className="settings-body">
        <h2 id="organization-setup-title">
          <Building2 size={20} /> Primeiro, sua empresa
        </h2>
        <p className="muted">
          Cadastre a empresa para vincular seus números com segurança. Você
          continuará nesta tela.
        </p>
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        {created ? (
          <>
            <p className="notice">
              Empresa cadastrada. Selecione para continuar.
            </p>
            <Button disabled={busy} onClick={() => void select(created)}>
              Selecionar empresa e continuar
            </Button>
          </>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (locked.current) return;
              locked.current = true;
              const name = String(
                new FormData(e.currentTarget).get("name") ?? "",
              ).trim();
              if (name.length < 2 || name.length > 120) {
                setError(
                  "Informe um nome de empresa entre 2 e 120 caracteres.",
                );
                locked.current = false;
                return;
              }
              setBusy(true);
              setError("");
              try {
                if (!supabase)
                  throw new Error(
                    "Entre na sua conta para cadastrar a empresa.",
                  );
                const { data, error } = await supabase.rpc(
                  "create_organization",
                  { org_name: name },
                );
                if (error)
                  throw new Error(
                    "Não foi possível confirmar o cadastro. Atualize suas empresas antes de tentar novamente.",
                  );
                if (typeof data !== "string")
                  throw new Error(
                    "Cadastro não confirmado. Atualize suas empresas antes de tentar novamente.",
                  );
                setCreated(data);
                toast.success("Empresa criada. Continue o cadastro do número.");
                await onCreated(data);
              } catch (e) {
                setError(
                  e instanceof Error
                    ? e.message
                    : "Não foi possível cadastrar a empresa.",
                );
              } finally {
                locked.current = false;
                setBusy(false);
              }
            }}
          >
            <Field label="Nome da empresa">
              <input
                id="connection-company-name"
                name="name"
                required
                minLength={2}
                maxLength={120}
                placeholder="Nome da sua empresa"
                disabled={busy || !supabase}
              />
            </Field>
            <Submit busy={busy || !supabase}>Criar empresa e continuar</Submit>
          </form>
        )}
        <Button
          variant="ghost"
          disabled={busy || !supabase}
          onClick={() => void select()}
        >
          <RefreshCw size={15} /> Já tenho empresa · Atualizar lista
        </Button>
      </div>
    </section>
  );
}
