import identity from "../brand/identity.json";
export const BRAND = identity;
export function pageTitle(page?: string) {
  return page ? `${page} · ${BRAND.name}` : BRAND.name;
}
export function applyPageBrand(page?: string) {
  document.title = pageTitle(page);
  for (const selector of [
    'meta[property="og:title"]',
    'meta[name="twitter:title"]',
  ])
    document.querySelector(selector)?.setAttribute("content", document.title);
}
export function brandedNotice(message: string) {
  // Legacy server response is a lookup key, not a product label. Keep SQL unchanged.
  const legacyMembershipNotice =
    "Peça ao usuário para criar seu acesso no Disparai primeiro";
  return message === legacyMembershipNotice
    ? `Peça ao usuário para criar seu acesso no ${BRAND.name} primeiro`
    : message;
}
