import { useRef, useState } from "react";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Field } from "./common";
import {
  ConsentConfirmation,
  emptyDeclaration,
  validDeclaration,
} from "./ConsentConfirmation";
import { callRpc } from "../lib/operations";
import { normalizePhone } from "../lib/contacts";
export function CampaignContactForm({
  org,
  campaignId,
  campaignName,
  onClose,
  onSaved,
}: {
  org: string | null;
  campaignId: string;
  campaignName: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(""),
    [phone, setPhone] = useState(""),
    [email, setEmail] = useState(""),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const [declaration, setDeclaration] = useState(emptyDeclaration);
  const [result, setResult] = useState<{
    added: boolean;
    authorized: boolean;
    consent_status: string;
  } | null>(null);
  const request = useRef(crypto.randomUUID());
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      title="Adicionar número à campanha"
      description={`Campanha: ${campaignName}. O número será incluído neste rascunho, sem iniciar envios ou alterar outras campanhas.`}
    >
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {result ? (
        <>
          <p role="status" className="notice">
            {result.added
              ? "Número adicionado ao rascunho."
              : "Este número já estava na campanha; nenhum destinatário foi duplicado."}
          </p>
          <p className={result.authorized ? "muted" : "notice error"}>
            {result.authorized
              ? "A autorização está registrada. Revise a campanha antes de ativar o envio."
              : result.consent_status === "excluded"
                ? "O contato possui descadastro ou autorização revogada e continuará excluído do envio."
                : "O número foi salvo sem autorização de envio. Registre o consentimento antes de ativar a campanha."}
          </p>
          <Button onClick={onClose}>Concluir</Button>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setError("");
            const normalized = normalizePhone(phone);
            if (!org || !normalized) {
              setError("Informe um telefone válido com DDD.");
              return;
            }
            if (declaration.confirmed && !validDeclaration(declaration)) {
              setError("Informe a origem e a referência da autorização.");
              return;
            }
            setBusy(true);
            try {
              const data = await callRpc("add_campaign_contact", {
                org,
                campaign: campaignId,
                entry: {
                  name: name.trim(),
                  phone: normalized,
                  email: email.trim() || null,
                },
                request_id: request.current,
                consent_declaration: declaration.confirmed
                  ? {
                      confirmed: true,
                      source: declaration.source.trim(),
                      evidence: declaration.evidence.trim(),
                    }
                  : null,
              });
              setResult(data);
              await onSaved();
            } catch (e) {
              setError(
                e instanceof Error
                  ? e.message
                  : "Não foi possível incluir o número na campanha.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <fieldset disabled={busy} className="import-fields">
            <Field label="Telefone com DDD">
              <input
                required
                inputMode="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </Field>
            <Field label="Nome do contato (opcional)">
              <input
                maxLength={200}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Se ficar vazio, usaremos o telefone"
              />
            </Field>
            <Field label="E-mail (opcional)">
              <input
                type="email"
                maxLength={254}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <p className="muted">
              Se o telefone já estiver cadastrado, o contato existente será
              reutilizado, preservando seu nome e seus dados.
            </p>
            <ConsentConfirmation
              value={declaration}
              onChange={setDeclaration}
            />
          </fieldset>
          <div className="actions mt">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={onClose}
            >
              Cancelar
            </Button>
            <Button
              type="submit"
              disabled={
                busy ||
                (declaration.confirmed && !validDeclaration(declaration))
              }
            >
              {busy ? "Salvando…" : "Adicionar à campanha"}
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
