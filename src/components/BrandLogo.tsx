import { BRAND } from "../lib/brand";
export function BrandLogo({ compact = false }: { compact?: boolean }) {
  const official = BRAND.assets.status === "official";
  return (
    <span className={`brand-logo ${compact ? "brand-logo-compact" : ""}`}>
      {official ? (
        <>
          {!compact && (
            <img
              className="brand-wordmark"
              src={BRAND.assets.wordmark}
              alt={BRAND.name}
              width={1280}
              height={427}
            />
          )}
          <img
            className="brand-compact"
            src={BRAND.assets.compact}
            alt={compact ? BRAND.compactName : ""}
            aria-hidden={!compact}
            width={1280}
            height={1280}
          />
        </>
      ) : (
        <span
          className="brand-fallback"
          aria-label={compact ? BRAND.compactName : BRAND.name}
        >
          {!compact && (
            <span className="brand-fallback-full">{BRAND.name}</span>
          )}
          <span className="brand-fallback-compact">{BRAND.compactName}</span>
        </span>
      )}
    </span>
  );
}
