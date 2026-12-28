import { existsSync } from "node:fs";
import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  projects: [
    { name: "sem-configuracao", testMatch: "**/app.spec.ts" },
    {
      name: "autenticado",
      testMatch: ["**/authenticated.spec.ts", "**/modules.spec.ts"],
      use: { baseURL: "http://127.0.0.1:4174" },
    },
    {
      name: "publicacao",
      testMatch: "**/runtime.spec.ts",
      use: { baseURL: "http://127.0.0.1:4175" },
    },
  ],
  use: {
    baseURL: "http://127.0.0.1:4173",
    browserName: "chromium",
    launchOptions: {
      executablePath: existsSync("/usr/bin/chromium")
        ? "/usr/bin/chromium"
        : undefined,
      args: ["--no-sandbox"],
    },
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "npm run dev -- --port 4173 --strictPort --bypass-lock",
      env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" },
      url: "http://127.0.0.1:4173",
      reuseExistingServer: false,
    },
    {
      command: "npm run dev -- --port 4174 --strictPort --bypass-lock",
      env: {
        VITE_SUPABASE_URL: "https://benxvkkscvnouuosdtyx.supabase.co",
        VITE_SUPABASE_ANON_KEY: "sb_publishable_e2e_placeholder",
      },
      url: "http://127.0.0.1:4174",
      reuseExistingServer: false,
    },
    {
      command:
        "npx vite build --outDir supabase/.generated/runtime-build && npx vite preview --outDir supabase/.generated/runtime-build --host 127.0.0.1 --port 4175 --strictPort --bypass-lock",
      env: { VITE_SUPABASE_URL: "", VITE_SUPABASE_ANON_KEY: "" },
      url: "http://127.0.0.1:4175",
      reuseExistingServer: false,
    },
  ],
  reporter: "list",
});
