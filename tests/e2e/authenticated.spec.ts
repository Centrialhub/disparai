import { test, expect } from "@playwright/test";

test("login, criação de empresa e cadastro de contato usam as operações autenticadas", async ({
  page,
}) => {
  const org = "11111111-1111-4111-8111-111111111111";
  const contacts: Record<string, unknown>[] = [];
  const organizations: { id: string; name: string }[] = [];
  const operations: string[] = [];
  await page.route(
    "https://benxvkkscvnouuosdtyx.supabase.co/**",
    async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      if (url.pathname === "/auth/v1/token") {
        expect(req.postDataJSON()).toMatchObject({
          email: "teste@example.com",
          password: "test-password-1234",
        });
        return route.fulfill({
          json: {
            access_token: "e2e-access-token",
            refresh_token: "e2e-refresh-token",
            expires_in: 3600,
            token_type: "bearer",
            user: {
              id: "22222222-2222-4222-8222-222222222222",
              email: "teste@example.com",
              aud: "authenticated",
              role: "authenticated",
              created_at: "2026-01-01T00:00:00Z",
            },
          },
        });
      }
      if (url.pathname.startsWith("/rest/v1/")) {
        expect(req.headers().authorization).toBe("Bearer e2e-access-token");
        if (url.pathname.endsWith("rpc/create_organization")) {
          expect(req.postDataJSON()).toEqual({ org_name: "Empresa de teste" });
          organizations.push({ id: org, name: "Empresa de teste" });
          operations.push("create_organization");
          return route.fulfill({ json: org });
        }
        if (url.pathname.endsWith("/organizations"))
          return route.fulfill({ json: organizations });
        if (url.pathname.endsWith("/contacts") && req.method() === "POST") {
          const body = req.postDataJSON();
          expect(body[0]).toMatchObject({
            organization_id: org,
            name: "Contato de teste",
            phone: "+5511999999999",
          });
          contacts.push({
            ...body[0],
            id: "33333333-3333-4333-8333-333333333333",
            created_at: "2026-01-01T00:00:00Z",
          });
          operations.push("insert_contact");
          return route.fulfill({ status: 201, body: "" });
        }
        if (url.pathname.endsWith("/contacts"))
          return route.fulfill({
            json: contacts,
            headers: { "content-range": `0-0/${contacts.length}` },
          });
        return route.fulfill({ json: [], headers: { "content-range": "*/0" } });
      }
      return route.fulfill({ json: {} });
    },
  );
  await page.goto("/");
  await page.getByLabel("E-mail", { exact: true }).fill("teste@example.com");
  await page.getByLabel("Senha", { exact: true }).fill("test-password-1234");
  await page.getByRole("button", { name: "Entrar na plataforma" }).click();
  await page.getByRole("link", { name: "Criar empresa", exact: true }).click();
  await page.getByLabel("Nome da empresa").fill("Empresa de teste");
  await page
    .getByRole("button", { name: "Criar empresa", exact: true })
    .click();
  await expect(page.locator(".workspace-copy")).toContainText(
    "Empresa de teste",
  );
  await expect(
    page.getByText("Crie um novo projeto Supabase exclusivo para o Disparai."),
  ).toHaveCount(0);
  await page.getByRole("link", { name: "Contatos", exact: true }).click();
  await page.getByRole("button", { name: "Novo contato", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Nome completo", { exact: true })
    .fill("Contato de teste");
  await dialog.getByLabel("WhatsApp", { exact: false }).fill("11999999999");
  await dialog.getByRole("button", { name: "Salvar contato" }).click();
  await expect(
    page.locator("table").getByText("Contato de teste", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell", { name: "+5511999999999", exact: true }),
  ).toBeVisible();
  expect(operations).toEqual(["create_organization", "insert_contact"]);
});

test("cadastro usa o domínio atual no link de confirmação", async ({
  page,
}) => {
  await page.route("**/auth/v1/signup*", async (route) => {
    expect(new URL(route.request().url()).searchParams.get("redirect_to")).toBe(
      "http://127.0.0.1:4174",
    );
    await route.fulfill({ json: { user: null, session: null } });
  });
  await page.goto("/");
  await page
    .getByRole("button", { name: "Ainda não tem acesso? Cadastre-se" })
    .click();
  await page.getByLabel("E-mail", { exact: true }).fill("teste@example.com");
  await page.getByLabel("Senha", { exact: true }).fill("test-password-1234");
  await page.getByRole("button", { name: "Criar acesso", exact: true }).click();
  await expect(
    page.getByText("Confira seu e-mail para continuar."),
  ).toBeVisible();
});
