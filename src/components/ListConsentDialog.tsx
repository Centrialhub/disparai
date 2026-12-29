import { useRef, useState } from "react";
import { toast } from "sonner";
import { Dialog } from "./ui/dialog";
import { Button } from "./ui/button";
import {
  ConsentConfirmation,
  emptyDeclaration,
  validDeclaration,
} from "./ConsentConfirmation";
import { callRpc } from "../lib/operations";
export function ListConsentDialog({
  org,
  listId,
  listName,
  onClose,
  onSaved,
}: {
  org: string | null;
  listId: string;
  listName: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const [declaration, setDeclaration] = useState(emptyDeclaration);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [result, setResult] = useState<{
    registered: number;
    already_authorized: number;
    excluded: number;
    total: number;
  } | null>(null);
  const request = useRef(crypto.randomUUID());
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !busy) onClose();
      }}
      title="Confirmar autorizações da lista"
      description={`Lista: ${listName}. A confirmação vale para todos os leads desta lista, independentemente da busca ou página aberta.`}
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
            excluídos por descadastro ou revogação. Total verificado:{" "}
            {result.total}.
          </p>
          <p className="muted">
            Nenhuma campanha foi ativada. Volte à campanha e confira novamente
            os destinatários antes de enviar.
          </p>
          <Button onClick={onClose}>Concluir</Button>
        </>
      ) : (
        <>
          <fieldset disabled={busy} className="import-fields">
            <ConsentConfirmation
              value={declaration}
              onChange={setDeclaration}
            />
          </fieldset>
          <div className="actions mt">
            <Button variant="outline" disabled={busy} onClick={onClose}>
              Cancelar
            </Button>
            <Button
              disabled={busy || !validDeclaration(declaration)}
              onClick={async () => {
                setBusy(true);
                setError("");
                try {
                  const data = await callRpc("confirm_list_consent", {
                    org,
                    list_id: listId,
                    request_id: request.current,
                    confirmed: true,
                    consent_source: declaration.source.trim(),
                    consent_evidence: declaration.evidence.trim(),
                  });
                  setResult(data);
                  await onSaved();
                  toast.success("Confirmação da lista registrada.");
                } catch (e) {
                  setError(
                    e instanceof Error
                      ? e.message
                      : "Não foi possível registrar as autorizações.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Registrando…" : "Registrar autorizações da lista"}
            </Button>
          </div>
        </>
      )}
    </Dialog>
  );
}
