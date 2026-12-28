import { useEffect, useState } from "react";
import { supabase, invoke } from "./supabase";
export async function callRpc(name: string, args: Record<string, unknown>) {
  if (!supabase) throw new Error("Entre na sua conta e selecione uma empresa.");
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}
export const resource = (
  org: string | null,
  kind: string,
  operation: string,
  id: string | null = null,
  data: Record<string, unknown> = {},
) =>
  callRpc("manage_resource", {
    org,
    resource: kind,
    operation,
    record_id: id,
    data,
  });
export const operations = (
  action: string,
  payload: Record<string, unknown> = {},
) => invoke("operations", action, payload);
function usePermission(org: string | null, adminOnly: boolean) {
  const [state, setState] = useState<{ org: string | null; allowed: boolean }>({
    org: null,
    allowed: false,
  });
  useEffect(() => {
    let active = true;
    if (org && supabase)
      void supabase
        .rpc("has_role", {
          org,
          roles: adminOnly ? ["admin"] : ["admin", "supervisor"],
        })
        .then(({ data }) => {
          if (active) setState({ org, allowed: data === true });
        });
    return () => {
      active = false;
    };
  }, [org, adminOnly]);
  return state.org === org && state.allowed;
}

export const useManager = (org: string | null) => usePermission(org, false);
export const useAdministrator = (org: string | null) =>
  usePermission(org, true);
