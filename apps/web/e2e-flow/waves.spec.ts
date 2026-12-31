import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { panelOf } from "../e2e/helpers";
import { submitRegister, syncNow } from "./helpers";

const api = "http://127.0.0.1:3012";

test("expedição em ondas em Campos Verdes: ondas ao vivo, abates, derrota e replay no mapa, com a API real", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`ondas-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar as ondas");
  await submitRegister(page);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  const world = page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mundo" });
  await world.click();
  await panelOf(page).getByRole("button", { name: "Recrutar personagem", exact: true }).click();
  await page.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Guerreiro" })).toBeVisible();

  await world.click();
  await page.getByRole("button", { name: "Iniciar atividade de Guerreiro" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await start.getByRole("combobox", { name: "Destino" }).selectOption("green-fields");
  // Sem poções, a expedição só pode terminar em derrota. O campo existe quando a conta recebe as iniciais (D-348).
  const reserve = start.getByRole("textbox", { name: "Reservar Poção de vida menor" });
  await expect(reserve).toBeVisible();
  await reserve.fill("0");
  await start.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(start).toBeHidden();
  await page.getByRole("link", { name: "Ver expedição de Guerreiro" }).click();

  const field = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(field.getByRole("heading", { name: /^Onda \d de 4$/ })).toBeVisible({ timeout: 20_000 });
  await expect(field.getByText(/inimigos? em campo/)).toBeVisible();
  await expect(field.locator("[data-field='green-fields'] canvas")).toBeVisible();

  // O trecho e a morte do recruta já aconteceram quando o relógio do servidor salta dez minutos.
  expect((await request.post(`${api}/test/clock`, { data: { advanceMs: 10 * 60_000 } })).ok()).toBe(true);
  // A cena pode encerrar a atividade sozinha; o selo é o atalho quando ela ainda está aberta.
  const last = page.getByRole("heading", { name: "Última atividade" });
  if (!await last.isVisible()) await syncNow(page).catch(() => undefined);
  await expect(last).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Personagem derrotado", { exact: true })).toBeVisible();
  const kills = page.getByRole("term").filter({ hasText: "Abates" }).locator("xpath=following-sibling::dd[1]");
  await expect.poll(async () => Number(await kills.textContent())).toBeGreaterThan(0);

  await page.getByRole("link", { name: "Ver último combate" }).click();
  await expect(page.getByRole("heading", { name: "Guerreiro contra 4 ondas" })).toBeVisible();
  await expect(page.locator("[data-field='green-fields'] canvas")).toBeVisible();
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await expect(page.getByRole("heading", { name: "Derrota" })).toBeVisible();
});

test("expedição com ritmo escolhido: o servidor o confirma e o reinício num clique o repete, com a API real", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`ritmo-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar o ritmo");
  await submitRegister(page);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  const world = page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mundo" });
  await world.click();
  await panelOf(page).getByRole("button", { name: "Recrutar personagem", exact: true }).click();
  await page.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Guerreiro" })).toBeVisible();

  await world.click();
  await page.getByRole("button", { name: "Iniciar atividade de Guerreiro" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await start.getByRole("combobox", { name: "Destino" }).selectOption("green-fields");
  await expect(start.getByRole("radio", { name: "Normal" })).toBeChecked();
  await expect(start.getByRole("radio", { name: /^Agressivo/ })).toBeDisabled();
  await start.locator("label", { hasText: "Cauteloso" }).first().click();
  const sent = page.waitForResponse((response) => response.url().endsWith("/api/activities") && response.request().method() === "POST");
  await start.getByRole("button", { name: "Iniciar atividade" }).click();
  expect(await (await sent).json()).toMatchObject({ locationId: "green-fields", pace: "cautious" });
  await expect(start).toBeHidden();
  await page.getByRole("link", { name: "Ver expedição de Guerreiro" }).click();
  await expect(page.getByRole("region", { name: "Campos Verdes" })).toContainText("Em expedição · Cauteloso");

  await page.getByRole("button", { name: "Parar atividade" }).click();
  const stop = page.getByRole("dialog", { name: "Parar a atividade?" });
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();
  await expect(page.getByText("Ritmo: Cauteloso.")).toBeVisible();
  const again = page.waitForResponse((response) => response.url().endsWith("/api/activities") && response.request().method() === "POST");
  await page.getByRole("button", { name: "Reiniciar expedição", exact: true }).click();
  expect(await (await again).json()).toMatchObject({ pace: "cautious" });
  await expect(page.getByRole("region", { name: "Campos Verdes" })).toContainText("Em expedição · Cauteloso");
});
