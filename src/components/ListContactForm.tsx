import { useEffect, useRef, useState } from "react";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Field } from "./common";
import { callRpc } from "../lib/operations";
import { normalizePhone } from "../lib/contacts";
import type { Row } from "../lib/data";
import { toast } from "sonner";
export function ListContactForm({
  org,
  listId,
  contact,
  open,
  onOpenChange,
  onSaved,
}: {
  org: string | null;
  listId: string;
  contact: Row | null;
  open: boolean;
  onOpenChange: (value: boolean) => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const key = useRef(crypto.randomUUID());
  useEffect(() => {
    if (open) {
      setName(String(contact?.name ?? ""));
      setPhone(String(contact?.phone ?? ""));
      setEmail(String(contact?.email ?? ""));
      setError("");
      key.current = crypto.randomUUID();
    }
  }, [open, contact, listId]);
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!busy) onOpenChange(v);
      }}
      title={contact ? "Editar contato da lista" : "Adicionar contato à lista"}
      description="O telefone identifica o contato. As alterações de nome e e-mail aparecem também nas outras listas em que ele participa."
    >
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setError("");
          const normalized = normalizePhone(phone);
          if (!org || !normalized) {
            setError("Informe um telefone válido com DDD.");
            return;
          }
          setBusy(true);
          try {
            await callRpc("merge_contact_list", {
              org,
              list_id: listId,
              entries: [
                {
                  name: name.trim(),
                  phone: normalized,
                  email: email.trim() || null,
                  custom_fields: {},
                },
              ],
              request_id: key.current,
              update_existing: true,
              filename: null,
            });
            await onSaved();
            toast.success(
              contact ? "Contato atualizado." : "Contato salvo na lista.",
            );
            onOpenChange(false);
          } catch (e) {
            setError(
              e instanceof Error
                ? e.message
                : "Não foi possível salvar o contato.",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {error && (
          <p className="notice error" role="alert">
            {error}
          </p>
        )}
        <Field label="Nome do contato">
          <input
            required
            minLength={1}
            maxLength={200}
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
          />
        </Field>
        <Field label="Telefone com DDD">
          <input
            required
            value={phone}
            readOnly={!!contact}
            disabled={busy}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
          />
        </Field>
        <Field label="E-mail (opcional)">
          <input
            type="email"
            maxLength={254}
            value={email}
            disabled={busy}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <p className="muted">
          Incluir ou editar um contato não registra autorização de envio e não
          altera os destinatários de campanhas já salvas.
        </p>
        <Button type="submit" disabled={busy || !name.trim()}>
          {busy
            ? "Salvando…"
            : contact
              ? "Salvar contato"
              : "Adicionar à lista"}
        </Button>
      </form>
    </Dialog>
  );
}
