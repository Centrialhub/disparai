import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
const root = new URL("../", import.meta.url);
export function emailTemplates(
  brand = JSON.parse(
    readFileSync(new URL("src/brand/identity.json", root), "utf8"),
  ),
) {
  const definitions = {
    confirmation: [
      "Confirme seu acesso",
      "Confirme seu endereço de e-mail para concluir seu cadastro.",
      "Confirmar e-mail",
    ],
    recovery: [
      "Recupere seu acesso",
      "Recebemos uma solicitação para redefinir sua senha. Se foi você, use o botão abaixo.",
      "Redefinir senha",
    ],
    invite: [
      "Você recebeu um convite",
      "Você foi convidado para acessar a plataforma. Use o link para continuar.",
      "Aceitar convite",
    ],
    magic_link: [
      "Seu link de acesso",
      "Use o botão para entrar na sua conta com segurança.",
      "Entrar na plataforma",
    ],
    email_change: [
      "Confirme a alteração de e-mail",
      "Confirme esta alteração somente se ela foi solicitada por você.",
      "Confirmar alteração",
    ],
    reauthentication: [
      "Confirme sua identidade",
      "Use o código abaixo para confirmar esta ação na sua conta.",
      "",
    ],
  };
  const escape = (s) =>
    s
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const header =
    brand.assets?.status === "official"
      ? `<img src="{{ .SiteURL }}${escape(brand.assets.wordmark)}" alt="${escape(brand.name)}" width="220" style="display:block;max-width:100%;height:auto;border:0" />`
      : escape(brand.name);
  return Object.entries(definitions).map(([kind, [title, body, action]]) => ({
    kind,
    subject: `${title} · ${brand.name}`,
    html: `<!doctype html>
<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} · ${escape(brand.name)}</title></head>
<body style="margin:0;background:#f6f7f9;font-family:Arial,sans-serif;color:${brand.palette.graphite}">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:${brand.palette.white};border:1px solid #e3e7ec;border-radius:12px">
<tr><td style="padding:28px;background:${brand.palette.graphite};color:${brand.palette.white};font-size:23px;font-weight:bold">${header}</td></tr>
<tr><td style="padding:28px"><h1 style="font-size:23px;margin:0 0 16px">${escape(title)}</h1><p style="font-size:16px;line-height:1.6;margin:0 0 24px">${escape(body)}</p>
${action ? `<a href="{{ .ConfirmationURL }}" style="display:inline-block;background:${brand.palette.support};color:#052e18;padding:14px 22px;border-radius:8px;text-decoration:none;font-weight:bold">${escape(action)}</a>` : '<p style="font-size:28px;letter-spacing:4px;font-weight:bold">{{ .Token }}</p>'}
<p style="font-size:13px;line-height:1.6;color:#626f7e;margin:24px 0 0">Se você não solicitou esta ação, ignore esta mensagem. Não compartilhe seu link ou código de acesso.</p></td></tr>
<tr><td style="padding:20px 28px;border-top:1px solid #e3e7ec;font-size:13px;color:#626f7e">${escape(brand.slogan)}<br>${escape(brand.name)}</td></tr>
</table></td></tr></table></body></html>
`,
  }));
}
export function generateBrandEmails() {
  mkdirSync(new URL("supabase/templates/", root), { recursive: true });
  for (const template of emailTemplates())
    writeFileSync(
      new URL(`supabase/templates/${template.kind}.html`, root),
      template.html,
    );
  const configURL = new URL("supabase/config.toml", root);
  const config = readFileSync(configURL, "utf8")
    .split("# Brand-only local templates.")[0]
    .split("# BEGIN BRANDED_EMAIL_TEMPLATES")[0]
    .trimEnd();
  const sections = emailTemplates()
    .map(
      (t) =>
        `[auth.email.template.${t.kind}]\nsubject = ${JSON.stringify(t.subject)}\ncontent_path = "./supabase/templates/${t.kind}.html"`,
    )
    .join("\n");
  writeFileSync(
    configURL,
    config +
      "\n\n# BEGIN BRANDED_EMAIL_TEMPLATES\n# Local template content only; no production publication or email delivery.\n" +
      sections +
      "\n# END BRANDED_EMAIL_TEMPLATES\n",
  );
  return {
    generated: emailTemplates().map((t) => t.kind),
    networkRequests: 0,
    emailsSent: 0,
  };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  console.log(JSON.stringify(generateBrandEmails()));
