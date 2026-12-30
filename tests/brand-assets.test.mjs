import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { auditBrand } from "../scripts/audit-brand.mjs";
import { emailTemplates } from "../scripts/generate-brand-emails.mjs";
test("marca: auditoria distingue rótulos visíveis de chaves e registra originais ausentes sem aprovar derivados", () => {
  const report = auditBrand();
  assert.deepEqual(report.visibleLegacyIssues, []);
  assert.ok(report.preservedInternalReferences.length > 0);
  if (report.logoStatus !== "official")
    assert.equal(report.officialAssetsReady, false);
  assert.equal(report.messagesSent, 0);
});
test("marca: e-mails preservam ações Supabase, não incluem scripts e correspondem aos arquivos versionados", () => {
  for (const template of emailTemplates()) {
    assert.ok(template.subject.includes("Dispare360°"));
    assert.ok(template.html.includes("Disparou. Respondeu. Vendeu."));
    assert.ok(
      template.html.includes(
        template.kind === "reauthentication"
          ? "{{ .Token }}"
          : "{{ .ConfirmationURL }}",
      ),
    );
    assert.equal(/<script|javascript:|DisparAI/i.test(template.html), false);
    assert.equal(
      readFileSync(
        new URL(`../supabase/templates/${template.kind}.html`, import.meta.url),
        "utf8",
      ),
      template.html,
    );
  }
  const brand = JSON.parse(
    readFileSync(
      new URL("../src/brand/identity.json", import.meta.url),
      "utf8",
    ),
  );
  const official = {
    ...brand,
    assets: {
      ...brand.assets,
      status: "official",
      wordmark: "/brand/original.svg",
    },
  };
  assert.ok(
    emailTemplates(official).every((t) =>
      t.html.includes('src="{{ .SiteURL }}/brand/original.svg"'),
    ),
  );
});
