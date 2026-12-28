import { useAdministrator } from "../lib/operations";
import { useState } from "react";
import { FileCheck2, Plus, RefreshCw, Eye } from "lucide-react";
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
  statusLabel,
} from "../components/common";
import { useRows, notifyError, type Row } from "../lib/data";
import { gateway } from "../lib/supabase";
export function Templates({ org }: { org: string | null }) {
  const { rows, loading, error, refresh } = useRows("templates", org);
  const { rows: connections } = useRows("connections", org);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [language, setLanguage] = useState("");
  const [connection, setConnection] = useState("");
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [body, setBody] = useState("");
  const [advanced, setAdvanced] = useState("");
  const manage = useAdministrator(org);
  const filtered = rows.filter(
    (t) =>
      String(t.name).toLowerCase().includes(search.toLowerCase()) &&
      (!category || t.category === category) &&
      (!language || t.language === language) &&
      (!connection || t.connection_id === connection),
  );
  async function sync() {
    if (!connection) {
      toast.error("Selecione o número para sincronizar.");
      return;
    }
    setBusy(true);
    try {
      const r = await gateway("templates.sync", {
        organization_id: org,
        connection_id: connection,
      });
      toast.success(`${r.count} templates sincronizados com a Meta.`);
      await refresh();
    } catch (e) {
      notifyError(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHead
        eyebrow="MENSAGENS APROVADAS"
        title="Templates"
        description="Mensagens consistentes, relevantes e aprovadas pela Meta."
        action={
          <div className="actions">
            <Button
              variant="outline"
              disabled={busy || !manage}
              onClick={() => void sync()}
            >
              <RefreshCw size={16} /> Sincronizar Meta
            </Button>
            <Button disabled={!manage} onClick={() => setOpen(true)}>
              <Plus size={17} /> Novo template
            </Button>
          </div>
        }
      />
      <section className="panel">
        <div className="table-toolbar">
          <SearchBox
            value={search}
            onChange={setSearch}
            placeholder="Buscar template"
          />
          <div className="actions filter-controls">
            <select
              aria-label="Número"
              value={connection}
              onChange={(e) => setConnection(e.target.value)}
            >
              <option value="">Todos os números</option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {String(c.name)}
                </option>
              ))}
            </select>
            <select
              aria-label="Categoria"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="">Todas as categorias</option>
              <option value="MARKETING">Marketing</option>
              <option value="UTILITY">Utility</option>
              <option value="AUTHENTICATION">Authentication</option>
            </select>
            <select
              aria-label="Idioma"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
            >
              <option value="">Todos os idiomas</option>
              {[...new Set(rows.map((r) => String(r.language)))].map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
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
                  <th>Nome</th>
                  <th>Categoria</th>
                  <th>Idioma</th>
                  <th>Status Meta</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {filtered.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <b>{String(t.name)}</b>
                    </td>
                    <td>{String(t.category)}</td>
                    <td>{String(t.language)}</td>
                    <td>
                      <Badge
                        tone={
                          t.status === "APPROVED"
                            ? "green"
                            : t.status === "REJECTED"
                              ? "red"
                              : "neutral"
                        }
                      >
                        {statusLabel[String(t.status)] ?? String(t.status)}
                      </Badge>
                    </td>
                    <td>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label="Ver template"
                        onClick={() => setDetail(t)}
                      >
                        <Eye size={17} />
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <Empty
            title="Sua mensagem começa com um template"
            description="Conecte um número oficial e sincronize os templates existentes, ou envie um novo para análise da Meta."
            icon={<FileCheck2 size={27} />}
            action={
              <Button variant="outline" onClick={() => setOpen(true)}>
                <Plus size={16} /> Preparar template
              </Button>
            }
          />
        )}
      </section>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title="Novo template"
        description="O envio cria uma solicitação real de aprovação na Meta. A aprovação nunca é presumida."
      >
        <form
          onSubmit={async (e) => {
            const v = formValues(e);
            if (
              !window.confirm(
                "Enviar este template para análise da Meta? Esta é uma operação externa real.",
              )
            )
              return;
            setBusy(true);
            try {
              await gateway("templates.create", {
                organization_id: org,
                connection_id: v.connection_id,
                template: {
                  name: v.name,
                  category: v.category,
                  language: v.language,
                  components: advanced.trim()
                    ? JSON.parse(advanced)
                    : [
                        ...(v.header
                          ? [{ type: "HEADER", format: "TEXT", text: v.header }]
                          : []),
                        { type: "BODY", text: v.body },
                        ...(v.footer
                          ? [{ type: "FOOTER", text: v.footer }]
                          : []),
                      ],
                },
              });
              toast.success(
                "Solicitação enviada à Meta. Sincronize para consultar o status.",
              );
              setOpen(false);
              await refresh();
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Número oficial">
            <select name="connection_id" required defaultValue="">
              <option value="" disabled>
                Selecione
              </option>
              {connections.map((c) => (
                <option key={c.id} value={c.id}>
                  {String(c.name)}
                </option>
              ))}
            </select>
          </Field>
          <div className="form-grid">
            <Field label="Nome (letras minúsculas e _)">
              <input
                name="name"
                pattern="[a-z0-9_]+"
                required
                maxLength={512}
              />
            </Field>
            <Field label="Categoria">
              <select name="category">
                <option value="MARKETING">Marketing</option>
                <option value="UTILITY">Utility</option>
                <option value="AUTHENTICATION">Authentication</option>
              </select>
            </Field>
          </div>
          <Field label="Idioma">
            <select name="language">
              <option value="pt_BR">Português (Brasil)</option>
              <option value="en_US">English (US)</option>
              <option value="es">Español</option>
            </select>
          </Field>
          <Field label="Cabeçalho (opcional)">
            <input name="header" maxLength={60} />
          </Field>
          <Field
            label="Corpo da mensagem"
            hint="Use texto fixo aqui, ou preencha os componentes avançados com exemplos para variáveis, mídia e botões."
          >
            <textarea
              name="body"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              required
              maxLength={1024}
              rows={4}
            />
          </Field>
          <Field label="Rodapé (opcional)">
            <input name="footer" maxLength={60} />
          </Field>
          <Field
            label="Componentes avançados em JSON (opcional)"
            hint="Para variáveis, botões, mídia ou Authentication, informe os componentes oficiais com exemplos exigidos pela Meta. Cabeçalhos de mídia exigem um handle já obtido pelo upload oficial da Meta."
          >
            <textarea
              rows={5}
              value={advanced}
              onChange={(e) => setAdvanced(e.target.value)}
              maxLength={24000}
              placeholder='[{"type":"BODY","text":"Sua mensagem"}]'
            />
          </Field>
          <div className="whatsapp-bubble template-preview">
            <p>{body || "Sua mensagem aparecerá aqui."}</p>
          </div>
          <Submit busy={busy}>Enviar para aprovação</Submit>
        </form>
      </Dialog>
      <Dialog
        open={!!detail}
        onOpenChange={(o) => {
          if (!o) setDetail(null);
        }}
        title={String(detail?.name ?? "Detalhes")}
        description="Conteúdo e status retornados pela Meta."
      >
        {detail && (
          <>
            <Button
              variant="ghost"
              disabled={busy || !manage || detail.status === "DELETED"}
              onClick={async () => {
                if (
                  !confirm(
                    "Excluir este template na Meta? A exclusão é real e o histórico local será preservado.",
                  )
                )
                  return;
                setBusy(true);
                try {
                  await gateway("templates.delete", {
                    organization_id: org,
                    connection_id: detail.connection_id,
                    template_id: detail.id,
                    confirmed: true,
                  });
                  toast.success("Meta confirmou a exclusão.");
                  setDetail(null);
                  await refresh();
                } catch (e) {
                  notifyError(e);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Excluir na Meta
            </Button>
            <div className="import-counts">
              <Badge>{String(detail.category)}</Badge>
              <Badge>{String(detail.language)}</Badge>
              <Badge tone={detail.status === "APPROVED" ? "green" : "neutral"}>
                {statusLabel[String(detail.status)] ?? String(detail.status)}
              </Badge>
            </div>
            <div className="whatsapp-bubble template-preview">
              {(
                detail.components as {
                  type: string;
                  text?: string;
                  format?: string;
                  buttons?: { type: string; text: string }[];
                }[]
              ).map((c, i) => (
                <div key={i}>
                  {c.type === "HEADER" && (
                    <strong>{c.text ?? `Mídia: ${c.format}`}</strong>
                  )}
                  {c.type === "BODY" && <p>{c.text}</p>}
                  {c.type === "FOOTER" && <small>{c.text}</small>}
                  {c.type === "BUTTONS" &&
                    c.buttons?.map((b, i) => (
                      <div className="preview-button" key={i}>
                        {b.text} · {b.type}
                      </div>
                    ))}
                </div>
              ))}
            </div>
          </>
        )}
      </Dialog>
    </>
  );
}
