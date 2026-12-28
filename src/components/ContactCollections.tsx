import { useState } from "react";
import { FolderPlus, Tag, Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "./ui/button";
import { Dialog } from "./ui/dialog";
import { Empty, Field, Panel, Submit, formValues, Badge } from "./common";
import { mutate, notifyError, useRows } from "../lib/data";
import { supabase } from "../lib/supabase";
export function ContactCollections({ org }: { org: string | null }) {
  const { rows: lists, refresh: refreshLists } = useRows("contact_lists", org);
  const { rows: tags, refresh: refreshTags } = useRows("tags", org);
  const { rows: members, refresh: refreshMembers } = useRows(
    "contact_list_members",
    org,
  );
  const { rows: contactTags, refresh: refreshContactTags } = useRows(
    "contact_tags",
    org,
  );
  const { rows: contacts } = useRows("contacts", org);
  const [kind, setKind] = useState<"contact_lists" | "tags" | null>(null);
  const [selection, setSelection] = useState<{
    kind: "contact_list_members" | "contact_tags";
    id: string;
    name: string;
  } | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <div className="settings-grid mt">
        {[
          {
            table: "contact_lists" as const,
            title: "Listas de contatos",
            rows: lists,
            icon: FolderPlus,
          },
          { table: "tags" as const, title: "Etiquetas", rows: tags, icon: Tag },
        ].map((c) => (
          <Panel
            key={c.table}
            title={c.title}
            action={
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setKind(c.table)}
              >
                <Plus size={14} /> Criar
              </Button>
            }
          >
            {c.rows.length ? (
              <div className="collection-list">
                {c.rows.map((r) => (
                  <button
                    key={r.id}
                    onClick={async () => {
                      try {
                        if (!supabase || !org)
                          throw new Error("Configure o Supabase primeiro.");
                        const list = c.table === "contact_lists";
                        const { data, error, count } = await supabase
                          .from(list ? "contact_list_members" : "contact_tags")
                          .select("contact_id", { count: "exact" })
                          .eq("organization_id", org)
                          .eq(list ? "list_id" : "tag_id", r.id)
                          .limit(5001);
                        if (error) throw error;
                        if ((count ?? 0) > 1000)
                          throw new Error(
                            "Este agrupamento possui mais de 1.000 membros. A edição foi bloqueada para preservar os membros não carregados.",
                          );
                        setChecked(
                          (data ?? []).map((x) => String(x.contact_id)),
                        );
                        setSelection({
                          kind: list ? "contact_list_members" : "contact_tags",
                          id: r.id,
                          name: String(r.name),
                        });
                      } catch (e) {
                        notifyError(e);
                      }
                    }}
                  >
                    <c.icon size={17} />
                    <b>{String(r.name)}</b>
                    <Badge>
                      {
                        (c.table === "contact_lists"
                          ? members
                          : contactTags
                        ).filter((x) =>
                          c.table === "contact_lists"
                            ? x.list_id === r.id
                            : x.tag_id === r.id,
                        ).length
                      }{" "}
                      contatos carregados
                    </Badge>
                  </button>
                ))}
              </div>
            ) : (
              <Empty
                title={
                  c.table === "contact_lists"
                    ? "Organize sua audiência"
                    : "Dê contexto aos seus contatos"
                }
                description="Crie agrupamentos para facilitar a seleção dos destinatários."
                icon={<c.icon size={23} />}
              />
            )}
          </Panel>
        ))}
      </div>
      <Dialog
        open={!!kind}
        onOpenChange={(o) => {
          if (!o) setKind(null);
        }}
        title={kind === "tags" ? "Nova etiqueta" : "Nova lista"}
      >
        <form
          onSubmit={async (e) => {
            const v = formValues(e);
            setBusy(true);
            try {
              await mutate(kind!, org, { name: v.name.trim() });
              toast.success("Agrupamento criado.");
              setKind(null);
              await Promise.all([refreshLists(), refreshTags()]);
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Nome">
            <input name="name" minLength={2} maxLength={80} required />
          </Field>
          <Submit busy={busy}>Criar</Submit>
        </form>
      </Dialog>
      <Dialog
        open={!!selection}
        onOpenChange={(o) => {
          if (!o) setSelection(null);
        }}
        title={selection?.name ?? "Contatos"}
        description="Escolha os contatos deste agrupamento. Esta operação não concede consentimento."
      >
        <div className="recipient-list">
          {contacts.length ? (
            contacts.map((c) => (
              <label key={c.id}>
                <input
                  type="checkbox"
                  checked={checked.includes(c.id)}
                  onChange={(e) =>
                    setChecked(
                      e.target.checked
                        ? [...checked, c.id]
                        : checked.filter((id) => id !== c.id),
                    )
                  }
                />
                <span>
                  <b>{String(c.name)}</b>
                  <small>{String(c.phone)}</small>
                </span>
              </label>
            ))
          ) : (
            <Empty
              title="Nenhum contato cadastrado"
              description="Cadastre ou importe os contatos antes de agrupá-los."
              icon={<Users size={23} />}
            />
          )}
        </div>
        <Button
          className="mt"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              if (!supabase || !org || !selection)
                throw new Error("Configure o Supabase primeiro.");
              const list = selection.kind === "contact_list_members";
              const { error } = await supabase.rpc("set_contact_collection", {
                org,
                collection: selection.id,
                collection_kind: list ? "list" : "tag",
                contacts: checked,
              });
              if (error) throw error;
              toast.success("Agrupamento atualizado.");
              setSelection(null);
              await Promise.all([refreshMembers(), refreshContactTags()]);
            } catch (e) {
              notifyError(e);
            } finally {
              setBusy(false);
            }
          }}
        >
          Salvar contatos
        </Button>
      </Dialog>
    </>
  );
}
