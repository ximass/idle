import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { panelOf } from "../e2e/helpers";
import { submitLogin, submitRegister } from "./helpers";

const api = "http://127.0.0.1:3012";
const hourMs = 3_600_000;

/**
 * login → personagem → atividade → retorno → recompensa → equipar → reiniciar, pela interface,
 * com API e banco reais. O "retorno" avança o relógio do servidor de teste em duas horas.
 */
test("primeiro ciclo jogável completo", async ({ page, request }) => {
  // Até duas esperas pela janela do limite de login (`submitLogin`) cabem no prazo.
  test.setTimeout(240_000);
  const email = `fluxo-${randomUUID()}@example.test`;
  const password = "uma frase longa para o fluxo completo";

  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await submitRegister(page);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();
  const expeditions = page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mundo" });

  // Sair e entrar de novo cobre o login com a conta recém-criada.
  // Abaixo de 768 px o dock tem "Mais"; acima, o HUD tem "Conta". Ambos abrem o mesmo diálogo com "Sair da conta".
  const account = (page.viewportSize()?.width ?? 0) < 768 ? "Mais" : "Conta";
  await page.getByRole("button", { name: account, exact: true }).click();
  await page.getByRole("dialog", { name: account }).getByRole("button", { name: "Sair da conta" }).click();
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  const presenceReady = page.waitForEvent("websocket", { predicate: (socket) => socket.url().endsWith("/api/presence"), timeout: 0 })
    .then((socket) => socket.waitForEvent("framereceived", (event) => event.payload === "ready").then(() => socket));
  await submitLogin(page);
  const presence = await presenceReady;

  await expeditions.click();
  await panelOf(page).getByRole("button", { name: "Recrutar personagem", exact: true }).click();
  await page.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Guerreiro" })).toBeVisible();

  await expeditions.click();
  await page.getByRole("button", { name: "Iniciar atividade de Guerreiro" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await start.getByRole("combobox", { name: "Destino" }).selectOption("test-boots-fields");
  await start.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(start).toBeHidden();
  await page.getByRole("link", { name: "Ver expedição de Guerreiro" }).click();
  await expect(page).toHaveURL(/\/expedicoes\//);
  const panel = page.getByRole("main");
  // O estado também aparece no HUD da equipe; o primeiro é o da barra da atividade.
  await expect(panel.getByText("Em expedição", { exact: true }).first()).toBeVisible();

  const field = panel.getByRole("figure", { name: "Campo de batalha" });
  await expect(field).toHaveAttribute("data-phase", "searching");
  await expect(field).toHaveAttribute("data-phase", "combat", { timeout: 12_000 });
  await expect(field.locator("canvas")).toBeVisible();

  // Simula a aba minimizada. O combate visual é pausado, mas a presença continua conectada.
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });
  await expect(field.locator("[data-render-state]")).toHaveAttribute("data-render-state", "paused");
  await presence.waitForEvent("framereceived", { predicate: (event) => event.payload === "alive", timeout: 35_000 });
  expect(presence.isClosed()).toBe(false);

  const accessToken = await page.evaluate(() => localStorage.getItem("medieval-rpg.session"));
  expect(accessToken).toBeTruthy();
  const path = new URL(page.url()).pathname;
  await page.goto("about:blank");
  const logout = await request.post(`${api}/auth/logout`, { headers: { Authorization: `Bearer ${accessToken}` } });
  expect(logout.status()).toBe(204);
  const clock = await request.post(`${api}/test/clock`, { data: { advanceMs: 2 * hourMs } });
  expect(clock.ok()).toBe(true);

  await page.goto("/entrar");
  await page.evaluate(() => localStorage.removeItem("medieval-rpg.session"));
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await submitLogin(page);
  const report = page.getByRole("dialog", { name: "Resumo de atividades" });
  await expect(report).toBeVisible();
  await expect(report.getByText("Guerreiro")).toBeVisible();
  await report.getByRole("combobox", { name: "Seção do resultado" }).selectOption({ label: "Itens obtidos" });
  await expect(report.getByText("Botas de treino")).toBeVisible();
  await report.getByRole("button", { name: "Continuar" }).click();
  await expect(report).toBeHidden();

  await page.goto(path);
  await panel.getByRole("link", { name: "Replay do último combate" }).click();
  await expect(page.getByRole("heading", { name: /^Guerreiro contra / })).toBeVisible();
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await expect(page.getByRole("heading", { name: /^(Vitória|Derrota|Empate no tempo limite)$/ })).toBeVisible();

  await page.goto("/inventario");
  await page.getByRole("button", { name: /Botas de treino.*Pés, livre/ }).first().click();
  const item = page.getByRole("dialog", { name: "Botas de treino" });
  await expect(item.getByText("Equipar encerra a atividade.")).toBeVisible();
  await item.getByRole("button", { name: "Equipar" }).click();
  await page.getByRole("dialog", { name: "Encerrar a atividade?" }).getByRole("button", { name: "Encerrar e equipar" }).click();
  await expect(item.getByRole("button", { name: "Remover de Guerreiro" })).toBeVisible();
  await page.keyboard.press("Escape");

  await expeditions.click();
  await page.getByRole("link", { name: "Ver expedição de Guerreiro" }).click();
  await expect(panel.getByRole("heading", { name: "Última atividade" })).toBeVisible();
  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Heróis" }).click();
  await panelOf(page).getByRole("link", { name: /^Guerreiro/ }).first().click();
  await page.getByRole("tab", { name: "Equipamento" }).click();
  await expect(page.getByRole("button", { name: /Pés\s*Botas de treino/ })).toBeVisible();
  // Os pés têm uma camada por pé (perto e longe), as duas com o mesmo item.
  await expect(panelOf(page).locator('[data-layer="training-boots"]').first()).toBeVisible();
  await expeditions.click();
  await page.getByRole("button", { name: "Reiniciar atividade de Guerreiro" }).click();
  const restart = page.getByRole("dialog", { name: "Reiniciar atividade" });
  await restart.getByRole("combobox", { name: "Destino" }).selectOption("green-fields");
  await restart.getByRole("button", { name: "Reiniciar atividade" }).click();
  await expect(restart).toBeHidden();
  await page.getByRole("link", { name: "Ver expedição de Guerreiro" }).click();
  await expect(page).toHaveURL(/\/expedicoes\//);
  await expect(panel.getByText("Em expedição", { exact: true }).first()).toBeVisible();
  await expect(panel.getByText(/termina em/)).toHaveCount(0);
});
