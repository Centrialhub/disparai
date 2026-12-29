import { Field } from "./common";
export type ConsentDeclaration = {
  confirmed: boolean;
  source: string;
  evidence: string;
};
export const emptyDeclaration = (): ConsentDeclaration => ({
  confirmed: false,
  source: "",
  evidence: "",
});
export const validDeclaration = (value: ConsentDeclaration) =>
  value.confirmed &&
  value.source.trim().length >= 3 &&
  value.evidence.trim().length >= 10;
export function ConsentConfirmation({
  value,
  onChange,
}: {
  value: ConsentDeclaration;
  onChange: (value: ConsentDeclaration) => void;
}) {
  return (
    <div className="mt">
      <label className="check-row">
        <input
          type="checkbox"
          checked={value.confirmed}
          onChange={(e) => onChange({ ...value, confirmed: e.target.checked })}
        />
        Estes leads já autorizaram receber mensagens pelo WhatsApp
      </label>
      {value.confirmed && (
        <>
          <Field label="Origem da autorização">
            <input
              value={value.source}
              onChange={(e) => onChange({ ...value, source: e.target.value })}
              minLength={3}
              maxLength={200}
              placeholder="Ex.: formulário da campanha de imóveis"
            />
          </Field>
          <Field label="Referência da autorização">
            <textarea
              value={value.evidence}
              onChange={(e) => onChange({ ...value, evidence: e.target.value })}
              minLength={10}
              maxLength={2000}
              placeholder="Ex.: endereço do formulário, nome da campanha e período dos cadastros com aceite para WhatsApp"
            />
          </Field>
          <p className="muted">
            Você confirma uma autorização já obtida. A origem, a referência, a
            data deste registro e seu usuário ficarão no histórico. Contatos
            descadastrados ou com autorização revogada não serão reativados.
          </p>
        </>
      )}
    </div>
  );
}
