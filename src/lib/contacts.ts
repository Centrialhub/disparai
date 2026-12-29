export function normalizePhone(input: string): string | null {
  const value = input.trim();
  if (!value || /[a-z]/i.test(value)) return null;
  let n = value.replace(/\D/g, "");
  if (n.startsWith("00")) n = n.slice(2);
  if (!value.startsWith("+") && (n.length === 10 || n.length === 11))
    n = "55" + n;
  if (!/^[1-9]\d{7,14}$/.test(n)) return null;
  return "+" + n;
}
export function inspectImport(
  rows: Record<string, string>[],
  nameKey: string,
  phoneKey: string,
  existing: string[] = [],
) {
  const seen = new Set(existing);
  return rows.map((row) => {
    const phone = normalizePhone(row[phoneKey] ?? "");
    const name = nameKey ? (row[nameKey] ?? "").trim() : (phone ?? "");
    const duplicate = !!phone && seen.has(phone);
    const reason = !phone
      ? "Telefone inválido"
      : !name
        ? "Nome não preenchido"
        : name.length > 200
          ? "Nome com mais de 200 caracteres"
          : duplicate
            ? "Telefone repetido"
            : "";
    const valid = !reason;
    if (valid && phone) seen.add(phone);
    return { name, phone, duplicate, valid, reason };
  });
}
