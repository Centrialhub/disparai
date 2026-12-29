import { test, expect } from "@playwright/test";
test("dashboard sem configuração não fabrica indicadores e navega pelos módulos", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", {
      name: "Seu próximo grande resultado começa aqui.",
    }),
  ).toBeVisible();
  await expect(page.locator(".stat-card>strong")).toHaveText([
    "—",
    "—",
    "—",
    "—",
  ]);
  await page.getByRole("link", { name: "Campanhas", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Campanhas", exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Nova campanha", exact: true }).click();
  await expect(page.getByRole("button", { name: "Continuar" })).toBeDisabled();
  await expect(page.getByText("Sua base ainda está vazia")).toBeVisible();
  expect(errors).toEqual([]);
});
test("importação CSV mapeia colunas, identifica inválidos e duplicados", async ({
  page,
}) => {
  await page.goto("/contatos");
  await page.getByRole("button", { name: "Importar contatos" }).click();
  await page.getByLabel("Selecionar planilha").setInputFiles({
    name: "contatos.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(
      "nome,telefone\nAna,11999999999\nRepetida,+55 11 99999-9999\nInválida,abc",
    ),
  });
  await expect(page.getByText("1 válidos", { exact: true })).toBeVisible();
  await expect(page.getByText("1 duplicados", { exact: true })).toBeVisible();
  await expect(page.getByText("1 inválidos", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Importar contatos válidos" }).click();
  await expect(
    page.getByText("Configure o novo Supabase antes de importar."),
  ).toBeVisible();
});
test("tema persiste, layout mobile cabe na tela e navegação funciona", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ativar tema escuro" }).click();
  await page.reload();
  await expect(page.locator("html")).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Abrir menu" }).click();
  await page.getByRole("link", { name: "Contatos", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Contatos", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".sidebar")).not.toHaveClass(/mobile-open/);
  const width = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    viewport: window.innerWidth,
  }));
  expect(width.scroll).toBeLessThanOrEqual(width.viewport);
  await page.screenshot({ path: "test-results/mobile.png", fullPage: true });
});
test("dashboard desktop renderiza com fontes locais e sem erros de navegação", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1080 });
  await page.goto("/");
  await page.screenshot({ path: "test-results/dashboard.png", fullPage: true });
  for (const path of [
    "/numeros",
    "/templates",
    "/configuracoes",
    "/conversas",
    "/agentes",
    "/conhecimento",
    "/relatorios",
  ]) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
  }
  await expect(
    page.getByText("Esta área ainda não está habilitada.", { exact: false }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Relatórios", exact: true }),
  ).toBeVisible();
});

test("importação XLSX lê células e oferece mapeamento de e-mail e campos personalizados", async ({
  page,
}) => {
  await page.goto("/contatos");
  await page
    .getByRole("button", { name: "Importar contatos", exact: true })
    .click();
  await page
    .getByLabel("Selecionar planilha")
    .setInputFiles("tests/fixtures/contatos.xlsx");
  await expect(page.getByText("1 válidos", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("combobox", {
      name: "Coluna de e-mail (opcional)",
      exact: true,
    }),
  ).toHaveValue("email");
  await page
    .getByLabel("Importar demais colunas como campos personalizados")
    .check();
});

test("clique real no seletor de arquivo abre o diálogo e carrega a planilha", async ({
  page,
}) => {
  await page.goto("/contatos");
  await page
    .getByRole("button", { name: "Importar contatos", exact: true })
    .click();
  const chooser = page.waitForEvent("filechooser");
  await page
    .getByText("Selecionar arquivo CSV ou Excel", { exact: true })
    .click();
  await (
    await chooser
  ).setFiles({
    name: "clique-real.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("nome,telefone\nAna,11999999999"),
  });
  await expect(page.getByText("1 válidos", { exact: true })).toBeVisible();
});
