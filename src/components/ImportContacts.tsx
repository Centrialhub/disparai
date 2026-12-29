import {
  contactTable,
  parseContactCsv,
  importMapping,
} from "../lib/contact-import";
import { useRef, useState } from "react";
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
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  org: string | null;
  existing: string[];
  onSaved: (result: { list_id: string }) => Promise<void>;
  initialName?: string;
}) {
  const [listName, setListName] = useState("");
  const [filename, setFilename] = useState("");
  const importId = useRef(crypto.randomUUID());
  const fileRequest = useRef(0);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [nameKey, setNameKey] = useState("");
  const [phoneKey, setPhoneKey] = useState("");
  const [emailKey, setEmailKey] = useState("");
  const [customColumns, setCustomColumns] = useState(false);
  const [busy, setBusy] = useState(false);
  const [importError, setImportError] = useState("");
  const [reading, setReading] = useState(false);
  const existingPhones = new Set(existing);
  const checked = inspectImport(rows, nameKey, phoneKey);
  async function load(file: File) {
    const request = ++fileRequest.current;
    setReading(true);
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
      setFilename(file.name);
      setListName(
        (initialName.trim() || file.name.replace(/\.(csv|xlsx)$/i, " "))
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
      title="Importar contatos"
      description="CSV ou XLSX, até 5 MB e 5.000 linhas. O arquivo não concede consentimento."
    >
      {importError && (
        <p className="notice error" role="alert">
          {importError}
        </p>
      )}
      <fieldset disabled={busy} className="import-fields">
        <div className="import-drop">
          <Upload size={26} />
          <b>Traga sua base para o Disparai</b>
          <input
            type="file"
            accept=".csv,.xlsx"
            disabled={busy}
            aria-label="Selecionar planilha"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void load(f);
            }}
          />
          <small>Telefones são normalizados para o padrão internacional.</small>
          {reading && <p role="status">Lendo e validando a planilha…</p>}
        </div>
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
                value={listName}
                onChange={(e) => setListName(e.target.value)}
                maxLength={120}
                minLength={3}
              />
            </Field>
            <p className="muted">
              A lista fica salva separadamente em Contatos. Telefones já
              cadastrados serão reutilizados sem alterar seus dados.
            </p>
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
            <Button
              disabled={
                busy ||
                (nameKey !== "" && nameKey === phoneKey) ||
                listName.trim().length < 3 ||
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
                  const result = await callRpc("import_contact_list", {
                    org,
                    list_name: listName.trim(),
                    entries: valid.map(
                      ({
                        organization_id: _org,
                        source: _source,
                        ...entry
                      }) => {
                        void _org;
                        void _source;
                        return entry;
                      },
                    ),
                    import_id: importId.current,
                    filename,
                  });
                  await onSaved(result);
                  toast.success(
                    "Lista importada e salva. Nenhum consentimento foi presumido.",
                  );
                  onOpenChange(false);
                  setRows([]);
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
              {busy ? "Importando..." : "Importar contatos válidos"}
            </Button>
          </>
        )}
      </fieldset>
    </Dialog>
  );
}
