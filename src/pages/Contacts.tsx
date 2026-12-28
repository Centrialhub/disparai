import { callRpc } from "../lib/operations";
import { ContactCollections } from "../components/ContactCollections";
import { useState } from "react";
import {
  Plus,
  Upload,
  Download,
  Users,
  ShieldCheck,
  Ban,
  MoreHorizontal,
  Pencil,
  Trash2,
} from "lucide-react";
import Papa from "papaparse";
import { readSheet } from "read-excel-file/browser";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Dialog } from "../components/ui/dialog";
import {
  Badge,
  Empty,
  Field,
  Loading,
  PageHead,
  SearchBox,
  Submit,
  formValues,
} from "../components/common";
import { mutate, notifyError, useRows, type Row } from "../lib/data";
import { inspectImport, normalizePhone } from "../lib/contacts";
import { downloadCsv, downloadJson, date } from "../lib/utils";
import { supabase } from "../lib/supabase";
export function Contacts({ org }: { org: string | null }) {
  const { rows, loading, error, refresh } = useRows("contacts", org);
  const { rows: consents, refresh: refreshConsents } = useRows(
    "contact_consents",
    org,
  );
  const { rows: optOuts, refresh: refreshOptOuts } = useRows("opt_outs", org);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [open, setOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<Row | null>(null);
  const [consentOpen, setConsentOpen] = useState(false);
  const opted = (id: string) => optOuts.some((o) => o.contact_id === id);
  const allowed = (id: string) =>
    !opted(id) && consents.some((c) => c.contact_id === id && !c.revoked_at);
  const filtered = rows.filter(
    (r) =>
      (String(r.name) + " " + r.phone)
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === "all" ||
        (filter === "allowed" ? allowed(r.id) : opted(r.id))),
  );
  return (
    <>
      <PageHead
        eyebrow="AUDIÊNCIA"
        title="Contatos"
        description="Pessoas, histórias e novas oportunidades. Sua base, bem organizada."
        action={
          <div className="actions">
            <Button variant="outline" onClick={() => setImportOpen(true)}>
              <Upload size={16} /> Importar contatos
            </Button>
            <Button
              onClick={() => {
                setSelected(null);
                setOpen(true);
              }}
            >
              <Plus size={17} /> Novo contato
            </Button>
          </div>
        }
      />
      <div className="summary-strip">
        <span>
          <Users size={18} />
          <b>{org ? rows.length : "—"}</b> contatos carregados
        </span>
        <span>
          <ShieldCheck size={18} />
          <b>{org ? rows.filter((r) => allowed(r.id)).length : "—"}</b> com
          consentimento
        </span>
        <span>
          <Ban size={18} />
          <b>{org ? optOuts.length : "—"}</b> descadastros
        </span>
      </div>
      <section className="panel">
        <div className="table-toolbar">
          <div className="tabs-inline">
            {[
              ["all", "Todos os contatos"],
              ["allowed", "Autorizados"],
              ["blocked", "Descadastrados"],
            ].map(([v, l]) => (
              <button
                className={filter === v ? "active" : ""}
                key={v}
                onClick={() => setFilter(v)}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="actions">
            <SearchBox
              value={search}
              onChange={setSearch}
              placeholder="Buscar nome ou telefone"
            />
            <Button
              variant="ghost"
              size="icon"
              aria-label="Exportar contatos carregados"
              disabled={!filtered.length}
              onClick={() =>
                downloadCsv(
                  "contatos-disparai.csv",
                  filtered.map((r) => ({
                    nome: r.name,
                    telefone: r.phone,
                    email: r.email,
                    origem: r.source,
                  })),
                )
              }
            >
              <Download size={18} />
            </Button>
          </div>
        </div>
        {error && <p className="notice error">{error}</p>}
        {loading ? (
          <Loading />
        ) : filtered.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Contato</th>
                  <th>Telefone</th>
                  <th>Consentimento</th>
                  <th>Origem</th>
                  <th>Adicionado em</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <div className="person-cell">
                        <span className="avatar small">
                          {String(r.name).slice(0, 2).toUpperCase()}
                        </span>
                        <div>
                          <b>{String(r.name)}</b>
                          <small>{String(r.email ?? "")}</small>
                        </div>
                      </div>
                    </td>
                    <td>{String(r.phone)}</td>
                    <td>
                      <Badge
                        tone={
                          allowed(r.id)
                            ? "green"
                            : opted(r.id)
                              ? "red"
                              : "neutral"
                        }
                      >
                        {allowed(r.id)
                          ? "Autorizado"
                          : opted(r.id)
                            ? "Descadastrado"
                            : "Não registrado"}
                      </Badge>
                    </td>
                    <td>{String(r.source)}</td>
                    <td>{date(r.created_at)}</td>
                    <td>
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={"Opções de " + r.name}
                        onClick={() => {
                          setSelected(r);
                          setConsentOpen(true);
                        }}
                      >
                        <MoreHorizontal size={18} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="table-footer">
              {filtered.length} contatos carregados · até 5.000 por carregamento
            </div>
          </div>
        ) : (
          <Empty
            title={
              search
                ? "Nenhum contato encontrado"
                : "Sua próxima conversa começa aqui"
            }
            description={
              search
                ? "Tente buscar outro nome ou telefone."
                : "Cadastre um contato ou importe sua base. O consentimento será registrado separadamente, com evidência."
            }
            icon={<Users size={26} />}
            action={
              <Button
                variant="outline"
                onClick={() => {
                  setSelected(null);
                  setOpen(true);
                }}
              >
                <Plus size={16} /> Adicionar contato
              </Button>
            }
          />
        )}
      </section>
      <ContactCollections org={org} />
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={selected ? "Editar contato" : "Novo contato"}
        description="O cadastro não concede autorização para campanhas."
      >
        <form
          onSubmit={async (e) => {
            const v = formValues(e);
            const phone = normalizePhone(v.phone);
            if (!phone) {
              toast.error("Informe um telefone válido com código do país.");
              return;
            }
            setBusy(true);
            try {
              await mutate(
                "contacts",
                org,
                { name: v.name.trim(), phone, email: v.email || null },
                selected?.id,
              );
              toast.success("Contato salvo.");
              setOpen(false);
              await refresh();
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nome completo">
            <input
              name="name"
              required
              maxLength={120}
              defaultValue={String(selected?.name ?? "")}
            />
          </Field>
          <Field
            label="WhatsApp"
            hint="Use o código do país. Ex.: +55 11 99999-9999"
          >
            <input
              name="phone"
              type="tel"
              required
              defaultValue={String(selected?.phone ?? "")}
            />
          </Field>
          <Field label="E-mail (opcional)">
            <input
              name="email"
              type="email"
              defaultValue={String(selected?.email ?? "")}
            />
          </Field>
          <Submit busy={busy}>Salvar contato</Submit>
        </form>
      </Dialog>
      <Dialog
        open={consentOpen}
        onOpenChange={setConsentOpen}
        title={String(selected?.name ?? "Contato")}
        description="Registre a origem e a evidência da autorização, ou interrompa os envios."
      >
        {selected && (
          <>
            {Object.entries(
              (selected.custom_fields ?? {}) as Record<string, unknown>,
            ).map(([k, v]) => (
              <p key={k}>
                <b>{k}:</b> {String(v)}
              </p>
            ))}
            <div className="actions mb">
              <Button
                variant="outline"
                onClick={() => {
                  setConsentOpen(false);
                  setOpen(true);
                }}
              >
                <Pencil size={14} /> Editar cadastro
              </Button>
              <Button
                variant="ghost"
                onClick={async () => {
                  try {
                    const data = await callRpc("export_contact", {
                      org,
                      contact: selected.id,
                    });
                    downloadJson("dados-do-contato.json", data);
                  } catch (e) {
                    notifyError(e);
                  }
                }}
              >
                <Download size={14} /> Exportar dados
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Excluir dados pessoais"
                onClick={async () => {
                  if (
                    !window.confirm(
                      "Excluir permanentemente os dados deste contato e seus históricos? Esta operação não pode ser desfeita.",
                    )
                  )
                    return;
                  try {
                    if (!supabase || !org) return;
                    const { error } = await supabase.rpc("erase_contact", {
                      org,
                      contact: selected.id,
                    });
                    if (error) throw error;
                    toast.success("Dados do contato excluídos.");
                    setConsentOpen(false);
                    await Promise.all([
                      refresh(),
                      refreshConsents(),
                      refreshOptOuts(),
                    ]);
                  } catch (e) {
                    notifyError(e);
                  }
                }}
              >
                <Trash2 size={15} />
              </Button>
            </div>
            <p className="notice">
              {String(selected.phone)} ·{" "}
              {allowed(selected.id)
                ? "Consentimento registrado"
                : "Sem autorização ativa"}
            </p>
            <form
              onSubmit={async (e) => {
                const v = formValues(e);
                setBusy(true);
                try {
                  if (!supabase || !org)
                    throw new Error("Configure o Supabase.");
                  if (opted(selected.id))
                    throw new Error(
                      "Contato descadastrado. Uma nova adesão exige fluxo de reconsentimento auditável.",
                    );
                  const { error } = await supabase.rpc("record_consent", {
                    org,
                    contact: selected.id,
                    consent_source: v.source,
                    consent_evidence: v.evidence,
                    granted: new Date(v.granted).toISOString(),
                  });
                  if (error) throw error;
                  toast.success("Consentimento registrado.");
                  setConsentOpen(false);
                  await refreshConsents();
                } catch (e) {
                  notifyError(e);
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Field label="Origem da autorização">
                <input
                  name="source"
                  minLength={3}
                  placeholder="Formulário de inscrição, contrato..."
                  required
                />
              </Field>
              <Field label="Evidência">
                <textarea
                  name="evidence"
                  minLength={3}
                  placeholder="Referência do registro verificável de consentimento"
                  required
                />
              </Field>
              <Field label="Data do consentimento">
                <input name="granted" type="datetime-local" required />
              </Field>
              <Submit busy={busy}>Registrar consentimento</Submit>
            </form>
            <Button
              variant="destructive"
              className="mt"
              disabled={busy || opted(selected.id)}
              onClick={async () => {
                try {
                  if (!supabase || !org) return;
                  const { error } = await supabase.rpc("opt_out", {
                    org,
                    contact: selected.id,
                    reason_text: "Descadastro registrado pelo operador",
                  });
                  if (error) throw error;
                  toast.success(
                    "Descadastro registrado. Pendências na fila canceladas.",
                  );
                  setConsentOpen(false);
                  await Promise.all([refreshConsents(), refreshOptOuts()]);
                } catch (e) {
                  notifyError(e);
                }
              }}
            >
              <Ban size={15} /> Registrar descadastro
            </Button>
          </>
        )}
      </Dialog>
      <ImportContacts
        open={importOpen}
        onOpenChange={setImportOpen}
        org={org}
        existing={rows.map((r) => String(r.phone))}
        onSaved={refresh}
      />
    </>
  );
}
function ImportContacts({
  open,
  onOpenChange,
  org,
  existing,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (b: boolean) => void;
  org: string | null;
  existing: string[];
  onSaved: () => Promise<void>;
}) {
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [columns, setColumns] = useState<string[]>([]);
  const [nameKey, setNameKey] = useState("");
  const [phoneKey, setPhoneKey] = useState("");
  const [emailKey, setEmailKey] = useState("");
  const [customColumns, setCustomColumns] = useState(false);
  const [busy, setBusy] = useState(false);
  const checked = inspectImport(rows, nameKey, phoneKey, existing);
  async function load(file: File) {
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
      setEmailKey(cols.find((c) => /e.?mail/i.test(c)) ?? "");
      setRows(data);
      setColumns(cols);
      setNameKey(cols.find((c) => /nome|name/i.test(c)) ?? cols[0]);
      setPhoneKey(
        cols.find((c) => /telefone|phone|whatsapp/i.test(c)) ?? cols[1] ?? "",
      );
    } catch (e) {
      notifyError(e);
    }
  }
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="Importar contatos"
      description="CSV ou XLSX, até 5 MB e 5.000 linhas. O arquivo não concede consentimento."
    >
      <div className="import-drop">
        <Upload size={26} />
        <b>Traga sua base para o Disparai</b>
        <input
          type="file"
          accept=".csv,.xlsx"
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
            <Badge tone="red">
              {checked.filter((r) => !r.valid && !r.duplicate).length} inválidos
            </Badge>
          </div>
          <Button
            disabled={busy || !checked.some((r) => r.valid)}
            onClick={async () => {
              setBusy(true);
              try {
                if (!supabase || !org)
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
                const { error } = await supabase
                  .from("contacts")
                  .upsert(valid, {
                    onConflict: "organization_id,phone",
                    ignoreDuplicates: true,
                  });
                if (error) throw error;
                toast.success(
                  "Importação concluída. Nenhum consentimento foi presumido.",
                );
                onOpenChange(false);
                setRows([]);
                await onSaved();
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
