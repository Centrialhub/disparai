import { test, expect } from "@playwright/test";
import { PUBLIC_CONFIG_URL, PROJECT_URL } from "../../src/lib/public-config";

test("build sem variáveis conecta antes de renderizar o aplicativo", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.route(PUBLIC_CONFIG_URL, (route) =>
    route.fulfill({
      json: {
        url: PROJECT_URL,
        publishableKey: "sb_publishable_e2e_placeholder",
      },
    }),
  );
  await page.goto("/contatos");
  await expect(
    page.getByRole("button", { name: "Entrar na plataforma" }),
  ).toBeVisible();
  await expect(
    page.getByText("Aguardando seu novo projeto Supabase"),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("falha de configuração bloqueia o aplicativo e permite tentar novamente", async ({
  page,
}) => {
  let available = false;
  await page.route(PUBLIC_CONFIG_URL, (route) =>
    available
      ? route.fulfill({
          json: {
            url: PROJECT_URL,
            publishableKey: "sb_publishable_e2e_placeholder",
          },
        })
      : route.fulfill({ status: 503, json: { error: "indisponível" } }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Não foi possível conectar" }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Contatos", exact: true }),
  ).toHaveCount(0);
  available = true;
  await page.getByRole("button", { name: "Tentar novamente" }).click();
  await expect(
    page.getByRole("button", { name: "Entrar na plataforma" }),
  ).toBeVisible();
});
