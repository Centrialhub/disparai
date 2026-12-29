import {
  ConsentConfirmation,
  emptyDeclaration,
  validDeclaration,
} from "./ConsentConfirmation";
import {
  contactTable,
  parseContactCsv,
  importMapping,
} from "../lib/contact-import";
import { useId, useRef, useState } from "react";
import { readSheet } from "read-excel-file/browser";
import { Upload, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Badge, Field } from "./common";
import { inspectImport } from "../lib/contacts";
import { callRpc } from "../lib/operations";
import { downloadCsv } from "../lib/utils";
export function ImportContacts({
  open,
  onOpenChange,
  org,
  existing,
  onSaved,
  initialName = "",
  targetList,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  org: string | null;
  existing: string[];
  onSaved: (result: { list_id: string }) => Promise<void>;
  initialName?: string;
  targetList?: { id: string; name: string };
}) {
  const [declaration, setDeclaration] = useState(emptyDeclaration);
  const [listName, setListName] = useState("");
  const [filename, setFilename] = useState("");
  const importId = useRef(crypto.randomUUID());
  const fileRequest = useRef(0);
  const fileInputId = useId();
  const [dragging, setDragging] = useState(false);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasted, setPasted] = useState("");
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [nameKey, setNameKey] = useState("");
  const [phoneKey, setPhoneKey] = useState("");
  const [emailKey, setEmailKey] = useState("");
  const [customColumns, setCustomColumns] = useState(false);
  const [busy, setBusy] = useState(false);
  const [updateExisting, setUpdateExisting] = useState(false);
  const [importError, setImportError] = useState("");
  const [reading, setReading] = useState(false);
  const existingPhones = new Set(existing);
  const checked = inspectImport(rows, nameKey, phoneKey);
  async function load(file: File) {
    const request = ++fileRequest.current;
    setReading(true);
    setDeclaration(emptyDeclaration());
    setUpdateExisting(false);
    setFilename(file.name);
    setRows([]);
    setColumns([]);
    setImportError("");
    try {
      if (!/\.(csv|xlsx)$/i.test(file.name))
        throw new Error("Use um arquivo CSV ou XLSX.");
      if (file.size > 5 * 1024 * 1024)
        throw new Error("Limite de 5 MB por arquivo.");
      const table = file.name.toLowerCase().endsWith(".xlsx")
        ? contactTable(await readSheet(file))
        : parseContactCsv(new Uint8Array(await file.arrayBuffer()));
      const { rows: data, columns: cols } = table;
      if (request !== fileRequest.current) return;
      importId.current = crypto.randomUUID();
      setListName(
        (
          targetList?.name ||
          initialName.trim() ||
          file.name.replace(/\.(csv|xlsx)$/i, " ")
        )
          .trim()
          .slice(0, 120),
      );
      const mapping = importMapping(cols);
      setEmailKey(mapping.email);
      setRows(data);
      setColumns(cols);
      setNameKey(mapping.name);
      setPhoneKey(mapping.phone);
    } catch (e) {
      if (request === fileRequest.current) {
        setImportError(
          e instanceof Error ? e.message : "Não foi possível ler a planilha.",
        );
      }
    } finally {
      if (request === fileRequest.current) setReading(false);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!busy) onOpenChange(value);
      }}
      title={targetList ? "Atualizar lista existente" : "Importar contatos"}
      description="CSV ou XLSX, até 5 MB e 5.000 linhas. Você pode confirmar autorizações já obtidas ao importar."
    >
      {importError && (
        <p className="notice error" role="alert">
          {importError}
        </p>
      )}
      <fieldset disabled={busy} className="import-fields">
        <label
          htmlFor={fileInputId}
          className={`import-drop import-drop-target ${dragging ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            if (!busy) setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            if (busy) return;
            const files = e.dataTransfer.files;
            if (files.length !== 1) {
              setImportError("Arraste uma única planilha CSV ou XLSX.");
              return;
            }
            void load(files[0]);
          }}
        >
          <Upload size={28} />
          <b>Selecione ou arraste sua planilha aqui</b>
          <span className="btn btn-primary">
            Selecionar arquivo CSV ou Excel
          </span>
          <input
            id={fileInputId}
            className="import-file-input"
            type="file"
            accept=".csv,.xlsx"
            disabled={busy}
            aria-label="Selecionar planilha"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void load(file);
              e.target.value = "";
            }}
          />
          <small>
            {filename
              ? `Arquivo selecionado: ${filename}`
              : "CSV ou XLSX · até 5 MB · até 5.000 linhas"}
          </small>
          {reading && <p role="status">Lendo e validando a planilha…</p>}
        </label>
        <Button
          type="button"
          variant="outline"
          onClick={() => setPasteOpen((v) => !v)}
        >
          {pasteOpen ? "Ocultar dados colados" : "Colar dados da planilha"}
        </Button>
        {pasteOpen && (
          <div className="mt">
            <Field label="Dados copiados da planilha">
              <textarea
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
                rows={5}
                maxLength={5242880}
                placeholder={"nome\ttelefone\nAna\t11999999999"}
              />
            </Field>
            <p className="muted">
              Copie as células incluindo os títulos das colunas (Nome e
              Telefone), ou cole apenas uma coluna de telefones. Confira o
              mapeamento antes de importar.
            </p>
            <Button
              type="button"
              disabled={!pasted.trim() || reading}
              onClick={() =>
                void load(
                  new File([pasted], "lista-colada.csv", { type: "text/csv" }),
                )
              }
            >
              Carregar dados colados
            </Button>
          </div>
        )}
        <Button
          variant="ghost"
          onClick={() =>
            downloadCsv("modelo-contatos.csv", [
              { nome: "", telefone: "", email: "" },
            ])
          }
        >
          <Download size={15} /> Baixar planilha modelo
        </Button>
        {rows.length > 0 && (
          <>
            <Field label="Nome da lista importada">
              <input
                value={targetList?.name ?? listName}
                readOnly={!!targetList}
                onChange={(e) => setListName(e.target.value)}
                maxLength={120}
                minLength={3}
              />
            </Field>
            <p className="muted">
              A lista fica salva separadamente em Contatos. Telefones já
              cadastrados serão reutilizados sem alterar seus dados.
            </p>
            {targetList && (
              <>
                <p className="notice">
                  Os novos telefones serão adicionados a esta lista. Nenhum lead
                  será removido. Campanhas já salvas mantêm seus destinatários.
                </p>
                <label className="check-row">
                  <input
                    type="checkbox"
                    checked={updateExisting}
                    onChange={(e) => setUpdateExisting(e.target.checked)}
                  />
                  Atualizar nomes e dados preenchidos dos contatos existentes
                </label>
                <p className="muted">
                  Os cadastros são compartilhados entre listas da mesma empresa.
                  Campos vazios não apagam informações existentes.
                </p>
              </>
            )}
            <div className="form-grid">
              <Field label="Coluna de nome">
                <select
                  value={nameKey}
                  onChange={(e) => setNameKey(e.target.value)}
                >
                  <option value="">Sem nome — usar o telefone</option>
                  {columns.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
              <Field label="Coluna de telefone">
                <select
                  value={phoneKey}
                  onChange={(e) => setPhoneKey(e.target.value)}
                >
                  {columns.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            </div>
            <Field label="Coluna de e-mail (opcional)">
              <select
                value={emailKey}
                onChange={(e) => setEmailKey(e.target.value)}
              >
                <option value="">Não importar</option>
                {columns
                  .filter((c) => c !== nameKey && c !== phoneKey)
                  .map((c) => (
                    <option key={c}>{c}</option>
                  ))}
              </select>
            </Field>
            <label className="check-row">
              <input
                type="checkbox"
                checked={customColumns}
                onChange={(e) => setCustomColumns(e.target.checked)}
              />
              Importar demais colunas como campos personalizados
            </label>
            {nameKey && nameKey === phoneKey && (
              <p className="notice error">
                Nome e telefone devem usar colunas diferentes.
              </p>
            )}
            <div className="import-counts">
              <Badge tone="green">
                {checked.filter((r) => r.valid).length} válidos
              </Badge>
              <Badge>
                {checked.filter((r) => r.duplicate).length} duplicados
              </Badge>
              <Badge>
                {
                  checked.filter(
                    (r) => r.valid && r.phone && existingPhones.has(r.phone),
                  ).length
                }{" "}
                já cadastrados
              </Badge>
              <Badge tone="red">
                {checked.filter((r) => !r.valid && !r.duplicate).length}{" "}
                inválidos
              </Badge>
            </div>
            {checked.some((r) => !r.valid && !r.duplicate) && (
              <details className="import-issues">
                <summary>Ver linhas inválidas</summary>
                {checked
                  .map((r, index) => ({ ...r, line: index + 2 }))
                  .filter((r) => !r.valid && !r.duplicate)
                  .slice(0, 10)
                  .map((r) => (
                    <p key={r.line}>
                      Linha de dados {r.line - 1}: {r.reason}
                    </p>
                  ))}
                <small>
                  Exibindo até 10 problemas. Somente linhas válidas serão
                  importadas.
                </small>
              </details>
            )}
            <ConsentConfirmation
              value={declaration}
              onChange={setDeclaration}
            />
            <Button
              disabled={
                busy ||
                (declaration.confirmed && !validDeclaration(declaration)) ||
                (nameKey !== "" && nameKey === phoneKey) ||
                (!targetList && listName.trim().length < 3) ||
                !checked.some((r) => r.valid)
              }
              onClick={async () => {
                setBusy(true);
                setImportError("");
                try {
                  if (!org)
                    throw new Error(
                      "Configure o novo Supabase antes de importar.",
                    );
                  if (nameKey === phoneKey)
                    throw new Error(
                      "Nome e telefone devem usar colunas diferentes.",
                    );
                  const valid = checked
                    .map((r, index) => ({ ...r, index }))
                    .filter((r) => r.valid)
                    .map((r) => ({
                      name: r.name,
                      phone: r.phone,
                      source: "importação",
                      email: emailKey
                        ? rows[r.index][emailKey]?.trim() || null
                        : null,
                      custom_fields: customColumns
                        ? Object.fromEntries(
                            Object.entries(rows[r.index]).filter(
                              ([key]) =>
                                ![nameKey, phoneKey, emailKey].includes(key),
                            ),
                          )
                        : {},
                      organization_id: org,
                    }));
                  for (const [index, entry] of valid.entries()) {
                    if ((entry.email?.length ?? 0) > 254)
                      throw new Error(
                        `Contato válido ${index + 1}: o e-mail excede 254 caracteres.`,
                      );
                    if (
                      new TextEncoder().encode(
                        JSON.stringify(entry.custom_fields),
                      ).length > 32768
                    )
                      throw new Error(
                        `Contato válido ${index + 1}: os campos personalizados excedem 32 KB.`,
                      );
                  }
                  const entries = valid.map(
                    ({ organization_id: _org, source: _source, ...entry }) => {
                      void _org;
                      void _source;
                      return entry;
                    },
                  );
                  if (declaration.confirmed && !validDeclaration(declaration))
                    throw new Error(
                      "Informe a origem e a referência da autorização.",
                    );
                  const result = await callRpc(
                    declaration.confirmed
                      ? "import_authorized_contact_list"
                      : targetList
                        ? "merge_contact_list"
                        : "import_contact_list",
                    declaration.confirmed
                      ? {
                          org,
                          list_name: listName.trim(),
                          entries,
                          request_id: importId.current,
                          filename,
                          list_id: targetList?.id ?? null,
                          update_existing: updateExisting,
                          confirmed: true,
                          consent_source: declaration.source.trim(),
                          consent_evidence: declaration.evidence.trim(),
                        }
                      : targetList
                        ? {
                            org,
                            list_id: targetList.id,
                            entries,
                            request_id: importId.current,
                            update_existing: updateExisting,
                            filename,
                          }
                        : {
                            org,
                            list_name: listName.trim(),
                            entries,
                            import_id: importId.current,
                            filename,
                          },
                  );
                  await onSaved(result);
                  toast.success(
                    declaration.confirmed
                      ? `Lista salva: ${result.consent.registered} autorizações registradas, ${result.consent.already_authorized} já autorizados e ${result.consent.excluded} excluídos por descadastro ou revogação.`
                      : targetList
                        ? `Lista atualizada: ${result.added ?? 0} adicionados e ${result.updated ?? 0} cadastros atualizados.`
                        : "Lista importada e salva. Nenhum consentimento foi presumido.",
                  );
                  onOpenChange(false);
                  setDeclaration(emptyDeclaration());
                  setRows([]);
                  setPasted("");
                  setPasteOpen(false);
                } catch (e) {
                  setImportError(
                    e instanceof Error
                      ? e.message
                      : "Não foi possível concluir a importação.",
                  );
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy
                ? "Importando..."
                : targetList
                  ? "Aplicar atualização à lista"
                  : "Importar contatos válidos"}
            </Button>
          </>
        )}
      </fieldset>
    </Dialog>
  );
}
