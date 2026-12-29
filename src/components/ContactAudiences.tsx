import {
  CampaignConsentDialog,
  campaignConsentLabel,
} from "./CampaignConsentDialog";
import { CampaignContactForm } from "./CampaignContactForm";
import { ListConsentDialog } from "./ListConsentDialog";
import { ImportContacts } from "./ImportContacts";
import { ListContactForm } from "./ListContactForm";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowLeft, FolderOpen, Users, Download } from "lucide-react";
import { Button } from "./ui/button";
import { Empty, Loading, SearchBox, Badge } from "./common";
import { callRpc, useManager } from "../lib/operations";
import type { Row } from "../lib/data";
import { date, downloadCsv } from "../lib/utils";
export function ContactAudiences({
  org,
  kind,
  onManage,
  onConsentsChanged,
}: {
  org: string | null;
  kind: "campaigns" | "lists";
  onManage: (row: Row) => void;
  onConsentsChanged: () => Promise<void>;
}) {
  const canEditList = useManager(org);
  const [params, setParams] = useSearchParams();
  const audience = params.get("audience");
  const [bases, setBases] = useState<Row[]>([]),
    [rows, setRows] = useState<Row[]>([]),
    [total, setTotal] = useState(0),
    [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const [consentOpen, setConsentOpen] = useState(false);
  const [campaignContactOpen, setCampaignContactOpen] = useState(false);
  const [campaignConsentOpen, setCampaignConsentOpen] = useState(false);
  const [mergeOpen, setMergeOpen] = useState(false),
    [manualOpen, setManualOpen] = useState(false),
    [editing, setEditing] = useState<Row | null>(null);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    if (!org) {
      setBases([]);
      setRows([]);
      setLoading(false);
      return;
    }
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const list = await callRpc("contact_audiences", { org, kind });
          const detail = audience
            ? await callRpc("audience_contacts", {
                org,
                kind,
                audience,
                query_text: search,
                page_number: page,
              })
            : null;
          if (active) {
            setBases(list ?? []);
            setRows(detail?.rows ?? []);
            setTotal(detail?.total ?? 0);
          }
        } catch (e) {
          if (active) {
            setRows([]);
            setError(
              e instanceof Error
                ? e.message
                : "Não foi possível consultar a base.",
            );
          }
        } finally {
          if (active) setLoading(false);
        }
      })();
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [org, kind, audience, search, page, retry]);
  const current = bases.find((b) => b.id === audience);
  return (
    <section className="panel mt contact-audiences">
      {kind === "campaigns" &&
        audience &&
        current?.status === "draft" &&
        campaignContactOpen && (
          <CampaignContactForm
            key={audience}
            org={org}
            campaignId={audience}
            campaignName={String(current.name)}
            onClose={() => setCampaignContactOpen(false)}
            onSaved={async () => {
              setSearch("");
              setPage(0);
              setRetry((v) => v + 1);
              await onConsentsChanged();
            }}
          />
        )}

      {kind === "campaigns" &&
        audience &&
        current?.status === "draft" &&
        campaignConsentOpen && (
          <CampaignConsentDialog
            org={org}
            campaignId={audience}
            name={String(current.name)}
            onClose={() => setCampaignConsentOpen(false)}
            onSaved={async () => {
              await onConsentsChanged();
              setRetry((v) => v + 1);
            }}
          />
        )}
      {kind === "lists" && audience && (
        <>
          {consentOpen && (
            <ListConsentDialog
              key={audience}
              org={org}
              listId={audience}
              listName={String(current?.name ?? "Lista selecionada")}
              onClose={() => setConsentOpen(false)}
              onSaved={async () => {
                setRetry((v) => v + 1);
                await onConsentsChanged();
              }}
            />
          )}
          <ImportContacts
            key={`merge:${audience}`}
            open={mergeOpen}
            onOpenChange={setMergeOpen}
            org={org}
            existing={rows.map((r) => String(r.phone))}
            targetList={{
              id: audience,
              name: String(current?.name ?? "Lista selecionada"),
            }}
            onSaved={async () => {
              await onConsentsChanged();
              setSearch("");
              setPage(0);
              setRetry((v) => v + 1);
            }}
          />
          <ListContactForm
            org={org}
            listId={audience}
            contact={editing}
            open={manualOpen}
            onOpenChange={setManualOpen}
            onSaved={async () => {
              setSearch("");
              setPage(0);
              setRetry((v) => v + 1);
            }}
          />
        </>
      )}

      <div className="table-toolbar">
        <div>
          {audience ? (
            <>
              <Button
                variant="ghost"
                onClick={() => {
                  setParams({ view: kind });
                  setSearch("");
                  setPage(0);
                }}
              >
                <ArrowLeft size={16} />
                Voltar às {kind === "campaigns" ? "campanhas" : "listas"}
              </Button>
              <h3>{String(current?.name ?? "Leads da base")}</h3>
              <p className="muted">{total} leads encontrados nesta base.</p>
            </>
          ) : (
            <>
              <h3>
                {kind === "campaigns"
                  ? "Contatos por campanha"
                  : "Listas de leads"}
              </h3>
              <p className="muted">
                {kind === "campaigns"
                  ? "Abra uma campanha para ver apenas os leads vinculados a ela."
                  : "Cada importação mantém sua própria base. Um contato pode participar de mais de uma lista."}
              </p>
            </>
          )}
        </div>
        <div className="actions">
          {audience && (
            <>
              <SearchBox
                value={search}
                onChange={(v) => {
                  setSearch(v);
                  setPage(0);
                }}
                placeholder="Buscar nesta base"
              />
              <Button
                variant="outline"
                disabled={!rows.length || loading}
                onClick={() =>
                  downloadCsv(
                    "leads-pagina.csv",
                    rows.map((r) => ({
                      nome: r.name,
                      telefone: r.phone,
                      email: r.email,
                    })),
                  )
                }
              >
                <Download size={16} />
                Exportar página
              </Button>
            </>
          )}
          {kind === "campaigns" && audience && current?.status === "draft" && (
            <Button
              variant="outline"
              disabled={loading || !canEditList}
              onClick={() => setCampaignContactOpen(true)}
            >
              Adicionar número à campanha
            </Button>
          )}
          {kind === "campaigns" && audience && current?.status === "draft" && (
            <Button
              variant="outline"
              disabled={loading || !canEditList}
              onClick={() => setCampaignConsentOpen(true)}
            >
              {campaignConsentLabel}
            </Button>
          )}
          {kind === "lists" && audience && (
            <>
              <Button
                variant="outline"
                disabled={loading || !current || !canEditList}
                onClick={() => {
                  setEditing(null);
                  setManualOpen(true);
                }}
              >
                Adicionar contato à lista
              </Button>
              <Button
                variant="outline"
                disabled={loading || !current || !canEditList}
                onClick={() => setMergeOpen(true)}
              >
                Importar atualização
              </Button>
              <Button
                variant="outline"
                disabled={loading || !current || !canEditList}
                onClick={() => setConsentOpen(true)}
              >
                Confirmar autorizações da lista
              </Button>
            </>
          )}
          <Button variant="ghost" onClick={() => setRetry((v) => v + 1)}>
            Atualizar
          </Button>
        </div>
      </div>
      {kind === "campaigns" &&
        audience &&
        current &&
        current.status !== "draft" && (
          <p className="notice">
            Campanhas já ativadas preservam seus destinatários. A inclusão de
            números está disponível nos rascunhos.
          </p>
        )}
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {loading ? (
        <Loading />
      ) : audience ? (
        rows.length ? (
          <>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Nome</th>
                    <th>Telefone</th>
                    <th>E-mail</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <b>{String(r.name)}</b>
                      </td>
                      <td>{String(r.phone)}</td>
                      <td>{String(r.email ?? "—")}</td>
                      <td>
                        {kind === "lists" && (
                          <Button
                            variant="ghost"
                            onClick={() => {
                              setEditing(r);
                              setManualOpen(true);
                            }}
                            disabled={!canEditList}
                            aria-label={`Editar nome de ${String(r.name)}`}
                          >
                            Editar nome
                          </Button>
                        )}
                        <Button variant="ghost" onClick={() => onManage(r)}>
                          Gerenciar contato
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-toolbar">
              <Button
                variant="outline"
                disabled={page === 0}
                onClick={() => setPage((v) => v - 1)}
              >
                Anterior
              </Button>
              <span>
                Página {page + 1} · {total} leads
              </span>
              <Button
                variant="outline"
                disabled={(page + 1) * 100 >= total}
                onClick={() => setPage((v) => v + 1)}
              >
                Próxima
              </Button>
            </div>
          </>
        ) : (
          <Empty
            title="Nenhum lead encontrado"
            description="A base está vazia ou não há contatos para essa busca."
          />
        )
      ) : bases.length ? (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>{kind === "campaigns" ? "Campanha" : "Lista"}</th>
                <th>Leads</th>
                <th>Criada em</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {bases.map((b) => (
                <tr key={b.id}>
                  <td>
                    <div className="person-cell">
                      <FolderOpen size={20} />
                      <div>
                        <b>{String(b.name)}</b>
                        {!!b.source_filename && (
                          <small>{String(b.source_filename)}</small>
                        )}
                      </div>
                    </div>
                  </td>
                  <td>
                    <Badge>
                      <Users size={13} />
                      {Number(b.total)} leads
                    </Badge>
                  </td>
                  <td>{date(b.created_at)}</td>
                  <td>
                    <Button
                      variant="outline"
                      onClick={() => {
                        setParams({ view: kind, audience: b.id });
                        setSearch("");
                        setPage(0);
                      }}
                    >
                      Abrir leads de {String(b.name)}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty
          title={
            kind === "campaigns"
              ? "Nenhuma campanha salva"
              : "Nenhuma lista salva"
          }
          description="Importe uma planilha ao criar sua campanha para organizar os leads."
        />
      )}
    </section>
  );
}
