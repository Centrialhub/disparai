export function trustedEvolutionOrigin(
  raw: string,
  configured: string | undefined,
): string {
  if (!configured)
    throw new Error(
      "A origem Evolution não foi autorizada pelo administrador.",
    );
  const url = new URL(raw);
  const trusted = new URL(configured);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    url.port ||
    url.origin !== trusted.origin ||
    trusted.protocol !== "https:" ||
    trusted.pathname !== "/" ||
    trusted.username ||
    trusted.password ||
    trusted.search ||
    trusted.hash ||
    trusted.port
  )
    throw new Error("Origem Evolution não autorizada.");
  const host = url.hostname.toLowerCase();
  if (
    !host.includes(".") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "localhost" ||
    /^[\d.]+$/.test(host) ||
    host.includes(":") ||
    host.endsWith(".localhost")
  )
    throw new Error("Host Evolution inválido.");
  return url.origin;
}
export function isPublicIp(ip: string) {
  if (ip.includes(":")) {
    const n = ip.toLowerCase();
    if (
      n.startsWith("::") ||
      n.startsWith("fc") ||
      n.startsWith("fd") ||
      /^fe[89ab]/.test(n) ||
      n.startsWith("ff") ||
      n.startsWith("2001:db8:")
    )
      return false;
    return /^[23][0-9a-f]{3}:/.test(n);
  }
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((x) => !Number.isInteger(x) || x < 0 || x > 255))
    return false;
  const [a, b] = p;
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 168 || b === 0)) ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0)
  );
}
export function graphBase(version: string | undefined) {
  if (!version || !/^v\d+\.0$/.test(version))
    throw new Error(
      "Configure uma versão Graph suportada e validada no backend.",
    );
  return `https://graph.facebook.com/${version}`;
}
export async function encryptSecret(value: unknown, keyBase64: string) {
  const bytes = Uint8Array.from(atob(keyBase64), (c) => c.charCodeAt(0));
  if (bytes.length !== 32) throw new Error("Chave de criptografia inválida.");
  const key = await crypto.subtle.importKey("raw", bytes, "AES-GCM", false, [
    "encrypt",
  ]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    data,
  );
  return {
    v: 1,
    iv: btoa(String.fromCharCode(...iv)),
    ciphertext: btoa(String.fromCharCode(...new Uint8Array(ciphertext))),
  };
}
export async function decryptSecret<T>(
  payload: { v: number; iv: string; ciphertext: string },
  keyBase64: string,
): Promise<T> {
  if (payload.v !== 1) throw new Error("Versão de credencial não suportada.");
  const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey(
    "raw",
    bytes(keyBase64),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const data = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: bytes(payload.iv) },
    key,
    bytes(payload.ciphertext),
  );
  return JSON.parse(new TextDecoder().decode(data)) as T;
}
