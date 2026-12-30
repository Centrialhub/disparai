import { BrandLogo } from "./BrandLogo";
import { BRAND } from "../lib/brand";
export function ProductLoading() {
  return (
    <div className="product-loading" role="status">
      <BrandLogo compact />
      <span>Conectando ao {BRAND.name}…</span>
    </div>
  );
}
