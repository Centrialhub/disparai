import { brandedNotice } from "./brand";
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { toast } from "sonner";
export type Row = {
  id: string;
  organization_id: string;
  created_at: string;
  [key: string]: unknown;
};
export function useRows(table: string, org: string | null) {
  const key = `${org}:${table}`;
  const request = useRef(0);
  const [state, setState] = useState<{
    key: string;
    rows: Row[];
    loading: boolean;
    error: string;
  }>({ key, rows: [], loading: false, error: "" });
  const refresh = useCallback(async () => {
    const generation = ++request.current;
    const db = supabase;
    if (!db || !org) {
      setState({ key, rows: [], loading: false, error: "" });
      return;
    }
    setState((s) => ({
      key,
      rows: s.key === key ? s.rows : [],
      loading: true,
      error: "",
    }));
    try {
      const rows: Row[] = [];
      let count = 0;
      for (let offset = 0; offset < 5000; offset += 500) {
        let query = db
          .from(table)
          .select("*", { count: "exact" })
          .eq("organization_id", org);
        query =
          table === "organization_members"
            ? query.order("user_id")
            : query.order("created_at", { ascending: false }).order("id");
        const result = await query.range(offset, offset + 499);
        if (result.error) throw result.error;
        count = result.count ?? 0;
        rows.push(...((result.data ?? []) as Row[]));
        if ((result.data?.length ?? 0) < 500 || rows.length >= count) break;
      }
      if (generation === request.current)
        setState({
          key,
          rows,
          loading: false,
          error:
            count > 5000
              ? "Exibindo os primeiros 5.000 registros. Use a exportação administrativa para consultar toda a base."
              : "",
        });
    } catch {
      if (generation === request.current)
        setState({
          key,
          rows: [],
          loading: false,
          error:
            "Não foi possível carregar os dados. Verifique sua conexão e permissões.",
        });
    }
  }, [table, org, key]);
  const invalidate = useCallback(() => {
    request.current++;
  }, []);
  useEffect(() => {
    void refresh();
    return invalidate;
  }, [refresh, invalidate]);
  useEffect(() => {
    const db = supabase;
    if (
      !db ||
      !org ||
      ![
        "messages",
        "conversations",
        "campaigns",
        "campaign_recipients",
        "message_queue",
      ].includes(table)
    )
      return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = db
      .channel(`${table}:${org}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table,
          filter: `organization_id=eq.${org}`,
        },
        () => {
          clearTimeout(timer);
          timer = setTimeout(() => void refresh(), 200);
        },
      )
      .subscribe();
    const fallback = setInterval(() => void refresh(), 30000);
    return () => {
      clearTimeout(timer);
      clearInterval(fallback);
      void db.removeChannel(channel);
    };
  }, [table, org, refresh]);
  return {
    ...(state.key === key ? state : { rows: [], loading: !!org, error: "" }),
    refresh,
  };
}
export async function mutate(
  table: string,
  org: string | null,
  values: Record<string, unknown> | Record<string, unknown>[],
  id?: string,
) {
  if (!supabase || !org)
    throw new Error("Entre na sua conta e selecione uma empresa.");
  const rows = Array.isArray(values) ? values : [values];
  const query = id
    ? supabase
        .from(table)
        .update(rows[0])
        .eq("organization_id", org)
        .eq("id", id)
    : supabase
        .from(table)
        .insert(rows.map((r) => ({ ...r, organization_id: org })));
  const { error } = await query;
  if (error)
    throw new Error(
      error.code === "23505"
        ? "Já existe um registro com esses dados."
        : "Não foi possível salvar. Verifique os dados e suas permissões.",
    );
}
export function notifyError(e: unknown) {
  const message =
    e instanceof Error
      ? e.message
      : typeof e === "object" &&
          e &&
          "message" in e &&
          typeof e.message === "string"
        ? e.message
        : "Não foi possível concluir a operação.";
  toast.error(brandedNotice(message));
}
