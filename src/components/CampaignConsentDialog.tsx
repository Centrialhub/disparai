import { useRef, useState } from "react";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import { Field } from "./common";
import { callRpc } from "../lib/operations";
export const campaignConsentLabel =
  "Confirmar autorização de todos os destinatários";
export function CampaignConsentDialog({
  org,
  campaignId,
  contacts,
  name,
  onClose,
  onSaved,
}: {
  org: string | null;
  campaignId?: string;
  contacts?: string[];
  name: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [confirmed, setConfirmed] = useState(false),
    [source, setSource] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [result, setResult] = useState<{
    total: number;
    registered: number;
    already_authorized: number;
    excluded: number;
  } | null>(null);
  const request = useRef(crypto.randomUUID());
  return (
    <Dialog
      open
      title="Confirmar autorizações da campanha"
      description={
        campaignId
          ? `Campanha: ${name}. Vale para todos os destinatários do rascunho, em todas as páginas.`
          : `Campanha: ${name || "Nova campanha"}. Vale somente para os ${contacts?.length ?? 0} destinatários selecionados.`
      }
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {result ? (
        <>
          <p role="status" className="notice">
            {result.registered} autorizações registradas ·{" "}
            {result.already_authorized} já autorizados · {result.excluded}{" "}
            excluídos por descadastro ou revogação. Total: {result.total}.
          </p>
          <p className="muted">
            Nenhum envio foi iniciado. Revise os destinatários e confirme o
            envio separadamente.
          </p>
          <Button onClick={onClose}>Concluir</Button>
        </>
      ) : (
        <>
          <fieldset disabled={busy} className="import-fields">
            <label className="check-row">
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />
              Confirmo que todos estes destinatários já autorizaram receber
              mensagens pelo WhatsApp.
            </label>
            <Field label="Origem dos leads (opcional)">
              <input
                value={source}
                maxLength={200}
                onChange={(e) => setSource(e.target.value)}
                placeholder="Ex.: formulário da campanha de imóveis"
              />
            </Field>
            <p className="muted">
              Esta é uma declaração sua sobre a autorização já obtida,
              registrada com seu usuário e a data. Descadastros e revogações
              serão preservados.
            </p>
          </fieldset>
          <div className="actions mt">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              disabled={!confirmed || busy}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const data = await callRpc("confirm_campaign_consent", {
                    org,
                    request_id: request.current,
                    confirmed: true,
                    consent_source:
                      source.trim() ||
                      `Confirmação na campanha ${name || "Nova campanha"}`.slice(
                        0,
                        200,
                      ),
                    consent_evidence:
                      "O operador declarou explicitamente que todos os destinatários selecionados já autorizaram receber mensagens pelo WhatsApp.",
                    campaign: campaignId ?? null,
                    contacts: campaignId ? null : contacts,
                  });
                  setResult(data);
                  await onSaved();
                } catch (e) {
                  setError(
                    e instanceof Error
                      ? e.message
                      : "Não foi possível registrar a confirmação.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Registrando…" : "Confirmar para todos"}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
