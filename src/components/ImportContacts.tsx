import { useRef, useState } from "react";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/browser";
import { Upload, Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Badge, Field } from "./common";
import { inspectImport } from "../lib/contacts";
import { notifyError } from "../lib/data";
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
  const existingPhones = new Set(existing);
  const checked = inspectImport(rows, nameKey, phoneKey);
  async function load(file: File) {
    const request = ++fileRequest.current;
    setRows([]);
    setColumns([]);
    try {
      if (!/\.(csv|xlsx)$/i.test(file.name))
        throw new Error("Use um arquivo CSV ou XLSX.");
      if (file.size > 5 * 1024 * 1024)
        throw new Error("Limite de 5 MB por arquivo.");
      let data: Record<string, string>[] = [];
      if (file.name.toLowerCase().endsWith(".xlsx")) {
        const sheet = await readSheet(file);
        const headers = sheet[0]?.map(String) ?? [];
        data = sheet
          .slice(1)
          .map((row) =>
            Object.fromEntries(
              headers.map((k, i) => [k, String(row[i] ?? "")]),
            ),
          );
      } else {
        const parsed = Papa.parse<Record<string, string>>(await file.text(), {
          header: true,
          skipEmptyLines: "greedy",
        });
        if (parsed.errors.length)
          throw new Error(
            "CSV inválido. Confira o cabeçalho e os separadores.",
          );
        data = parsed.data;
      }
      if (data.length > 5000)
        throw new Error("Importe até 5.000 linhas por arquivo.");
      if (!data.length) throw new Error("Arquivo sem contatos.");
      const cols = Object.keys(data[0]);
      if (cols.some((c) => !c.trim()) || new Set(cols).size !== cols.length)
        throw new Error("As colunas precisam ter nomes únicos e preenchidos.");
      if (request !== fileRequest.current) return;
      importId.current = crypto.randomUUID();
      setFilename(file.name);
      setListName(
        (initialName.trim() || file.name.replace(/\.(csv|xlsx)$/i, " "))
          .trim()
          .slice(0, 120),
      );
      setEmailKey(cols.find((c) => /e.?mail/i.test(c)) ?? "");
      setRows(data);
      setColumns(cols);
      setNameKey(cols.find((c) => /nome|name/i.test(c)) ?? cols[0]);
      setPhoneKey(
        cols.find((c) => /telefone|phone|whatsapp/i.test(c)) ?? cols[1] ?? "",
      );
    } catch (e) {
      if (request === fileRequest.current) notifyError(e);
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
              {checked.filter((r) => !r.valid && !r.duplicate).length} inválidos
            </Badge>
          </div>
          <Button
            disabled={
              busy ||
              listName.trim().length < 3 ||
              !checked.some((r) => r.valid)
            }
            onClick={async () => {
              setBusy(true);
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
                const result = await callRpc("import_contact_list", {
                  org,
                  list_name: listName.trim(),
                  entries: valid.map(
                    ({ organization_id: _org, source: _source, ...entry }) => {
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
                notifyError(e);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Importando..." : "Importar contatos válidos"}
          </Button>
        </>
      )}
    </Dialog>
  );
}
