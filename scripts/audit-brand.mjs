import {
  existsSync,
  readFileSync,
  readdirSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const root = new URL("../", import.meta.url);
export function auditBrand() {
  const brand = JSON.parse(
    readFileSync(new URL("src/brand/identity.json", root), "utf8"),
  );
  const files = [];
  function walk(path) {
    for (const item of readdirSync(new URL(path, root), {
      withFileTypes: true,
    })) {
      const name = join(path, item.name);
      if (item.isDirectory()) walk(name + "/");
      else if (/\.(tsx?|json)$/.test(name)) files.push(name);
    }
  }
  walk("src/");
  const issues = [],
    preserved = [];
  for (const file of files) {
    readFileSync(new URL(file, root), "utf8")
      .split("\n")
      .forEach((line, i) => {
        if (!/disparai/i.test(line)) return;
        const internal =
          /disparai(?:-theme|-org:|:chat-draft:|:inbox-view:)/i.test(line) ||
          (file === "src/lib/brand.ts" &&
            line.includes(
              "Peça ao usuário para criar seu acesso no Disparai primeiro",
            ));
        (internal ? preserved : issues).push({
          file,
          line: i + 1,
          reason: internal
            ? "Identificador interno ou tradução de erro legado preservado"
            : "Revisar possível marca antiga visível",
        });
      });
  }
  const assets = [brand.assets.wordmark, brand.assets.compact].map((path) => ({
    path,
    present:
      /^\/brand\/[a-z0-9._-]+$/i.test(path) &&
      existsSync(new URL("public" + path, root)),
  }));
  const routesSource = readFileSync(new URL("src/App.tsx", root), "utf8");
  const routes = [...routesSource.matchAll(/path="([^"]+)"/g)]
    .map((m) => m[1])
    .filter((p) => p !== "*");
  const emailKinds = [
    "confirmation",
    "recovery",
    "invite",
    "magic_link",
    "email_change",
    "reauthentication",
  ];
  const emails = emailKinds.map((kind) => {
    const path = `supabase/templates/${kind}.html`;
    const body = existsSync(new URL(path, root))
      ? readFileSync(new URL(path, root), "utf8")
      : "";
    return {
      kind,
      branded: body.includes(brand.name) && body.includes(brand.slogan),
      actionPreserved: body.includes(
        kind === "reauthentication" ? "{{ .Token }}" : "{{ .ConfirmationURL }}",
      ),
    };
  });
  return {
    product: brand.name,
    compact: brand.compactName,
    slogan: brand.slogan,
    visibleLegacyIssues: issues,
    preservedInternalReferences: preserved,
    logoStatus: brand.assets.status,
    officialAssetsReady:
      brand.assets.status === "official" && assets.every((a) => a.present),
    assets,
    routes,
    emails,
    optionalSurfaces: {
      superAdmin: routes.some((p) => /super.?admin/i.test(p)),
      landingPage: false,
      pwaManifest:
        existsSync(new URL("public/manifest.webmanifest", root)) ||
        existsSync(new URL("public/manifest.json", root)),
    },
    networkRequests: 0,
    messagesSent: 0,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const report = auditBrand();
  if (process.argv.includes("--write")) {
    mkdirSync(new URL("docs/audit/", root), { recursive: true });
    writeFileSync(
      new URL("docs/audit/official-brand.json", root),
      JSON.stringify(report, null, 2) + "\n",
    );
  }
  console.log(JSON.stringify(report, null, 2));
  if (
    report.visibleLegacyIssues.length ||
    report.emails.some((e) => !e.branded || !e.actionPreserved) ||
    (process.argv.includes("--strict") && !report.officialAssetsReady)
  )
    process.exitCode = 1;
}
