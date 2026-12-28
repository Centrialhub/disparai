import { useCallback, useEffect, useState } from "react";
import { supabase } from "./supabase";
import { toast } from "sonner";
export type Row = {
  id: string;
  organization_id: string;
  created_at: string;
  [key: string]: unknown;
};
export function useRows(table: string, org: string | null) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    if (!supabase || !org) {
      setRows([]);
      return;
    }
    setLoading(true);
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .eq("organization_id", org)
      .order("created_at", { ascending: false })
      .limit(1000);
    setError(
      error
        ? "Não foi possível carregar os dados. Verifique sua conexão e permissões."
        : "",
    );
    setRows((data ?? []) as Row[]);
    setLoading(false);
  }, [table, org]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { rows, loading, error, refresh };
}
export async function mutate(
  table: string,
  org: string | null,
  values: Record<string, unknown> | Record<string, unknown>[],
  id?: string,
) {
  if (!supabase || !org)
    throw new Error(
      "Conecte seu novo projeto Supabase e entre em uma empresa.",
    );
  const rows = Array.isArray(values) ? values : [values];
  const q = id
    ? supabase
        .from(table)
        .update(rows[0])
        .eq("organization_id", org)
        .eq("id", id)
    : supabase
        .from(table)
        .insert(rows.map((r) => ({ ...r, organization_id: org })));
  const { error } = await q;
  if (error)
    throw new Error(
      error.code === "23505"
        ? "Já existe um registro com esses dados."
        : "Não foi possível salvar. Verifique os dados e suas permissões.",
    );
}
export function notifyError(e: unknown) {
  toast.error(
    e instanceof Error ? e.message : "Não foi possível concluir a operação.",
  );
}
