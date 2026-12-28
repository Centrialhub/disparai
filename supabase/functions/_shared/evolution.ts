// Contract reviewed against official Evolution tags 2.3.7 and 2.4.0.
// Return only connection metadata: fetchInstances also contains provider secrets.
export const SUPPORTED_EVOLUTION_VERSIONS = ["2.3.7", "2.4.0"] as const;
export class EvolutionContractError extends Error {
  constructor(
    message: string,
    public status = 502,
  ) {
    super(message);
  }
}
const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);
export function validatedEvolutionVersion(
  info: unknown,
  expected: string | undefined,
): string {
  if (!expected || !SUPPORTED_EVOLUTION_VERSIONS.some((v) => v === expected))
    throw new EvolutionContractError(
      "Configure uma versão Evolution revisada no backend: 2.3.7 ou 2.4.0.",
      503,
    );
  if (
    !object(info) ||
    typeof info.version !== "string" ||
    info.version !== expected
  )
    throw new EvolutionContractError(
      "A versão da Evolution difere da versão autorizada. Nenhuma instância foi alterada.",
      409,
    );
  return expected;
}
export function assertEvolutionReadPath(path: string) {
  const url = new URL(path, "https://read-only.invalid");
  if (
    url.origin !== "https://read-only.invalid" ||
    url.hash ||
    !path.startsWith("/") ||
    path.startsWith("//")
  )
    throw new EvolutionContractError(
      "Operação Evolution fora do contrato de leitura.",
      400,
    );
  if (path === "/") return;
  if (
    url.pathname !== "/instance/fetchInstances" ||
    [...url.searchParams.keys()].some((k) => k !== "instanceName") ||
    url.searchParams.getAll("instanceName").length > 1
  )
    throw new EvolutionContractError(
      "Operação Evolution fora do contrato de leitura.",
      400,
    );
  const name = url.searchParams.get("instanceName");
  if (name !== null && !/^[\w.-]{1,100}$/.test(name))
    throw new EvolutionContractError("Nome de instância inválido.", 400);
}
export type EvolutionInstance = {
  name: string;
  integration: string;
  connectionStatus: string | null;
  profileName: string | null;
  ownerJid: string | null;
  number: string | null;
  businessId: string | null;
};
function optionalString(
  record: Record<string, unknown>,
  key: string,
  max: number,
) {
  const value = record[key];
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || value.length > max)
    throw new EvolutionContractError(
      "A Evolution retornou metadados incompatíveis com a versão revisada.",
    );
  return value;
}
export function authorizedEvolutionInstance(
  payload: unknown,
  name: string,
): EvolutionInstance {
  if (!/^[\w.-]{1,100}$/.test(name))
    throw new EvolutionContractError("Nome de instância inválido.", 400);
  if (!Array.isArray(payload) || payload.length > 10000)
    throw new EvolutionContractError(
      "A Evolution deve retornar uma lista de instâncias no contrato 2.3.7/2.4.0.",
    );
  const selected = payload.filter((v) => object(v) && v.name === name);
  if (selected.length !== 1)
    throw new EvolutionContractError(
      "A instância autorizada não foi encontrada de forma única. Confira o nome técnico e a permissão da API Key.",
      404,
    );
  const record = selected[0] as Record<string, unknown>;
  const integration = optionalString(record, "integration", 100);
  if (!integration)
    throw new EvolutionContractError(
      "A Evolution não informou o tipo de integração da instância.",
    );
  return {
    name,
    integration,
    connectionStatus: optionalString(record, "connectionStatus", 32),
    profileName: optionalString(record, "profileName", 200),
    ownerJid: optionalString(record, "ownerJid", 120),
    number: optionalString(record, "number", 100),
    businessId: optionalString(record, "businessId", 100),
  };
}
export function evolutionEligibility(instances: EvolutionInstance[]) {
  return {
    official: instances.filter((i) => i.integration === "WHATSAPP-BUSINESS"),
    skipped: instances
      .filter((i) => i.integration !== "WHATSAPP-BUSINESS")
      .map((i) => ({ name: i.name, integration: i.integration })),
  };
}
export function evolutionConnectionMetadata(
  instance: EvolutionInstance,
  org: string,
  version: string,
) {
  if (instance.integration !== "WHATSAPP-BUSINESS")
    throw new EvolutionContractError(
      "Somente instâncias WHATSAPP-BUSINESS podem ser importadas.",
      400,
    );
  const numeric = (value: string | null) =>
    value && /^\d{1,30}$/.test(value) ? value : null;
  const phone = instance.ownerJid?.split("@")[0] ?? "";
  return {
    organization_id: org,
    name: instance.name,
    instance_name: instance.name,
    provider: "evolution",
    business_name: instance.profileName,
    phone: /^\+?[1-9]\d{7,14}$/.test(phone) ? phone : null,
    ...(numeric(instance.number)
      ? { phone_number_id: numeric(instance.number) }
      : {}),
    ...(numeric(instance.businessId)
      ? { waba_id: numeric(instance.businessId) }
      : {}),
    status: ["open", "close", "connecting"].includes(
      instance.connectionStatus ?? "",
    )
      ? instance.connectionStatus
      : "unverified",
    version,
  };
}
export function assertEvolutionMetaIdentity(
  instance: EvolutionInstance,
  phoneId: string,
  wabaId: string,
) {
  if (
    instance.integration !== "WHATSAPP-BUSINESS" ||
    instance.number !== phoneId ||
    (instance.businessId !== null && instance.businessId !== wabaId)
  )
    throw new EvolutionContractError(
      "O Phone Number ID e a WABA devem corresponder à instância oficial selecionada. Nenhuma credencial foi alterada.",
      400,
    );
  // businessId is optional in the official 2.3.7 DTO. The caller MUST still
  // verify ownership using Meta /{waba-id}/phone_numbers before storing its token.
}
