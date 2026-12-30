import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import brand from "./src/brand/identity.json" with { type: "json" };
function html(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
export default defineConfig({
  plugins: [
    {
      name: "official-product-brand",
      transformIndexHtml: {
        order: "pre",
        handler(source) {
          if (
            Object.values(brand.palette).some((c) => !/^#[a-f0-9]{6}$/i.test(c))
          )
            throw new Error("Paleta da marca inválida.");
          const description = `${brand.positioning} ${brand.slogan}`;
          const icons =
            brand.assets.status === "official"
              ? `<link rel="icon" href="${html(brand.assets.compact)}" /><link rel="apple-touch-icon" href="${html(brand.assets.compact)}" />`
              : "";
          return source
            .replaceAll("%PRODUCT_NAME%", html(brand.name))
            .replaceAll("%PRODUCT_COMPACT%", html(brand.compactName))
            .replaceAll("%PRODUCT_DESCRIPTION%", html(description))
            .replaceAll("%PRODUCT_GRAPHITE%", brand.palette.graphite)
            .replaceAll("%PRODUCT_ICONS%", icons)
            .replaceAll(
              "%PRODUCT_TOKENS%",
              `<style id="product-brand-tokens">:root{--brand-graphite:${brand.palette.graphite};--brand-white:${brand.palette.white};--brand-support:${brand.palette.support}}</style>`,
            );
        },
      },
    },
    react(),
    tailwindcss(),
  ],
  server: { host: "0.0.0.0", port: 3000 },
  build: { chunkSizeWarningLimit: 650 },
});
