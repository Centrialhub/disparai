import { useState } from "react";
import {
  Plus,
  Upload,
  Pencil,
  Trash2,
  FileText,
  RefreshCw,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "../components/ui/button";
import { Dialog } from "../components/ui/dialog";
import {
  PageHead,
  Panel,
  Empty,
  Field,
  Loading,
  Badge,
  Submit,
  SearchBox,
} from "../components/common";
import { useRows, notifyError, type Row } from "../lib/data";
import { operations, resource, useManager } from "../lib/operations";
import { supabase } from "../lib/supabase";
export function Knowledge({ org }: { org: string | null }) {
  const { rows: bases, refresh: refreshBases } = useRows(
    "knowledge_bases",
    org,
  );
  const { rows, loading, error, refresh } = useRows("knowledge_documents", org);
  const manage = useManager(org);
  const [open, setOpen] = useState(false),
    [selected, setSelected] = useState<Row | null>(null),
    [name, setName] = useState(""),
    [base, setBase] = useState(""),
    [content, setContent] = useState(""),
    [active, setActive] = useState(true),
    [busy, setBusy] = useState(false),
    [file, setFile] = useState<File | null>(null),
    [query, setQuery] = useState(""),
    [category, setCategory] = useState(""),
    [categoryName, setCategoryName] = useState("");
  function edit(row?: Row) {
    setSelected(row ?? null);
    setName(String(row?.name ?? ""));
    setBase(String(row?.base_id ?? bases[0]?.id ?? ""));
    setContent(String(row?.content ?? ""));
    setActive(row?.active !== false);
    setFile(null);
    setOpen(true);
  }
  async function process(id: string) {
    setBusy(true);
    try {
      const r = await operations("document.process", {
        organization_id: org,
        document_id: id,
      });
      toast.success(`${r.characters} caracteres processados e indexados.`);
      await refresh();
    } catch (e) {
      notifyError(e);
      await refresh();
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead
        title="Base de conhecimento"
        description="Conteúdos e documentos privados, pesquisados pelo agente com isolamento por empresa."
        action={
          <Button
            disabled={!org || !manage || !bases.length}
            onClick={() => edit()}
          >
            <Plus size={16} />
            Adicionar conteúdo
          </Button>
        }
      />
      <Panel title="Categorias">
        <form
          className="table-toolbar"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              await resource(org, "base", "save", null, { name: categoryName });
              setCategoryName("");
              await refreshBases();
              toast.success("Categoria criada.");
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nova categoria">
            <input
              value={categoryName}
              onChange={(e) => setCategoryName(e.target.value)}
              required
              minLength={2}
              maxLength={120}
            />
          </Field>
          <Submit busy={busy || !manage}>Criar categoria</Submit>
        </form>
        <div className="actions settings-body">
          {bases.map((b) => (
            <span key={b.id} className="pill">
              {String(b.name)}
              <Button
                size="icon"
                variant="ghost"
                disabled={!manage || busy}
                aria-label={"Renomear categoria " + b.name}
                onClick={async () => {
                  const next = prompt("Nome da categoria", String(b.name));
                  if (!next) return;
                  try {
                    await resource(org, "base", "save", b.id, {
                      name: next,
                      active: b.active,
                    });
                    await refreshBases();
                  } catch (e) {
                    notifyError(e);
                  }
                }}
              >
                <Pencil size={13} />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                disabled={!manage || busy}
                aria-label={"Excluir categoria " + b.name}
                onClick={async () => {
                  if (!confirm("Excluir categoria e seus conteúdos?")) return;
                  try {
                    await resource(org, "base", "delete", b.id);
                    await refreshBases();
                    await refresh();
                  } catch (e) {
                    notifyError(e);
                  }
                }}
              >
                <Trash2 size={13} />
              </Button>
            </span>
          ))}
        </div>
      </Panel>
      {error && <p className="notice error">{error}</p>}
      <Panel title="Conteúdos">
        <div className="table-toolbar">
          <SearchBox
            value={query}
            onChange={setQuery}
            placeholder="Buscar conteúdo"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            aria-label="Filtrar categoria"
          >
            <option value="">Todas as categorias</option>
            {bases.map((b) => (
              <option key={b.id} value={b.id}>
                {String(b.name)}
              </option>
            ))}
          </select>
        </div>
        {loading ? (
          <Loading />
        ) : rows.length ? (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Conteúdo</th>
                  <th>Categoria</th>
                  <th>Processamento</th>
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows
                  .filter(
                    (r) =>
                      String(r.name)
                        .toLowerCase()
                        .includes(query.toLowerCase()) &&
                      (!category || r.base_id === category),
                  )
                  .map((r) => (
                    <tr key={r.id}>
                      <td>
                        {String(r.name)}
                        <small>{r.active ? "Ativo" : "Inativo"}</small>
                      </td>
                      <td>
                        {String(
                          bases.find((b) => b.id === r.base_id)?.name ?? "—",
                        )}
                      </td>
                      <td>
                        <Badge
                          tone={
                            r.status === "ready"
                              ? "green"
                              : r.status === "failed"
                                ? "red"
                                : "neutral"
                          }
                        >
                          {(
                            {
                              ready: "Pronto",
                              pending: "Pendente",
                              processing: "Processando",
                              failed: "Falha",
                            } as Record<string, string>
                          )[String(r.status)] ?? String(r.status)}
                        </Badge>
                      </td>
                      <td>
                        <div className="actions">
                          <Button
                            variant="ghost"
                            aria-label={"Editar " + r.name}
                            disabled={!manage}
                            onClick={() => edit(r)}
                          >
                            <Pencil size={16} />
                          </Button>
                          {!!r.storage_path && (
                            <>
                              <Button
                                variant="ghost"
                                aria-label={"Processar " + r.name}
                                disabled={busy || !manage}
                                onClick={() => void process(r.id)}
                              >
                                <RefreshCw size={16} />
                              </Button>
                              <Button
                                variant="ghost"
                                aria-label={"Baixar " + r.name}
                                onClick={async () => {
                                  try {
                                    if (!supabase)
                                      throw new Error("Entre novamente.");
                                    const { data, error } =
                                      await supabase.storage
                                        .from("documents")
                                        .download(String(r.storage_path));
                                    if (error) throw error;
                                    const url = URL.createObjectURL(data);
                                    const a = document.createElement("a");
                                    a.href = url;
                                    a.download = String(r.name);
                                    a.click();
                                    URL.revokeObjectURL(url);
                                  } catch (e) {
                                    notifyError(e);
                                  }
                                }}
                              >
                                <Download size={16} />
                              </Button>
                            </>
                          )}
                          <Button
                            variant="ghost"
                            aria-label={"Excluir " + r.name}
                            disabled={busy || !manage}
                            onClick={async () => {
                              if (!confirm("Excluir este conteúdo da base?"))
                                return;
                              try {
                                await resource(org, "document", "delete", r.id);
                                if (r.storage_path && supabase)
                                  await supabase.storage
                                    .from("documents")
                                    .remove([String(r.storage_path)]);
                                await refresh();
                              } catch (e) {
                                notifyError(e);
                              }
                            }}
                          >
                            <Trash2 size={16} />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Conhecimento confirmado para suas conversas"
            description="Crie uma categoria e adicione textos, PDF ou DOCX. PDFs digitalizados precisam de OCR; não simulamos a leitura desses arquivos."
            icon={<FileText />}
          />
        )}
      </Panel>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={selected ? "Editar conteúdo" : "Adicionar conteúdo"}
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            let path: string | null = null;
            try {
              if (!org || !supabase) throw new Error("Selecione uma empresa.");
              if (file) {
                if (file.size > 5 * 1024 * 1024)
                  throw new Error("Arquivo maior que 5 MB.");
                const extension = file.name.split(".").pop()?.toLowerCase();
                if (!["txt", "pdf", "docx"].includes(extension ?? ""))
                  throw new Error("Use PDF, TXT ou DOCX.");
                path = `${org}/${crypto.randomUUID()}.${extension}`;
                const { error } = await supabase.storage
                  .from("documents")
                  .upload(path, file, {
                    contentType: file.type || "text/plain",
                    upsert: false,
                  });
                if (error) throw error;
              }
              const id = await resource(
                org,
                "document",
                "save",
                selected?.id ?? null,
                {
                  name,
                  base_id: base,
                  content: content || null,
                  active,
                  storage_path: path ?? selected?.storage_path ?? null,
                },
              );
              if (file)
                await operations("document.process", {
                  organization_id: org,
                  document_id: id,
                });
              toast.success("Conteúdo salvo.");
              setOpen(false);
              await refresh();
            } catch (error) {
              notifyError(error);
              await refresh();
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Título">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
              maxLength={200}
            />
          </Field>
          <Field label="Categoria">
            <select
              value={base}
              onChange={(e) => setBase(e.target.value)}
              required
            >
              <option value="">Selecione</option>
              {bases.map((b) => (
                <option value={b.id} key={b.id}>
                  {String(b.name)}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Texto confirmado">
            <textarea
              rows={8}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={200000}
            />
          </Field>
          {!selected && (
            <Field label="Ou enviar documento (PDF, TXT, DOCX; até 5 MB)">
              <input
                type="file"
                accept=".txt,.pdf,.docx"
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  if (!name) setName(e.target.files?.[0]?.name ?? "");
                }}
              />
            </Field>
          )}
          <label className="check-row">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
            />
            Ativo para consulta
          </label>
          <Submit busy={busy}>
            <Upload size={16} />
            Salvar conteúdo
          </Submit>
        </form>
      </Dialog>
    </>
  );
}
