import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { panelOf } from "../e2e/helpers";
import { submitRegister } from "./helpers";

const api = "http://127.0.0.1:3012";

test("recruta as três classes novas e usa as habilidades com a API real", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`habilidades-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar habilidades");
  await submitRegister(page);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  const recruits = [
    { className: "Arqueiro", skill: "Disparo Preciso", passive: "Cadência", anotherActive: "Flecha da Ruína" },
    { className: "Ladino", skill: "Ataque Furtivo", passive: "Toxicologia", anotherActive: "Epidemia" },
    { className: "Paladino", skill: "Escudo Sagrado", passive: "Pureza", anotherActive: "Bastião Sagrado" },
  ];
  let archerPath = "";
  for (const entry of recruits) {
    await page.goto("/equipe");
    await panelOf(page).getByRole("button", { name: /Recrutar personagem/ }).first().click();
    const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
    await recruit.getByText(entry.className, { exact: true }).click();
    await recruit.getByRole("button", { name: "Recrutar", exact: true }).click();
    // O título da classe também aparece no cartão da lista: espere a ficha aberta pelo recrutamento antes de ler a URL.
    await expect(page).toHaveURL(/\/equipe\/[^/?#]+/);
    await expect(page.getByRole("heading", { name: entry.className })).toBeVisible();
    if (entry.className === "Arqueiro") archerPath = new URL(page.url()).pathname;
    await page.getByRole("tab", { name: "Habilidades" }).click();
    await expect(page.getByRole("tabpanel").getByText(entry.skill, { exact: true })).toBeVisible();
    await expect(page.getByRole("tabpanel").getByText(entry.passive, { exact: true })).toBeVisible();
    const catalog = page.getByRole("tabpanel");
    await expect(catalog.locator("button[data-skill-id]")).toHaveCount(10);
    await catalog.getByRole("button", { name: `Ver habilidade: ${entry.anotherActive}`, exact: true }).click();
    await expect(page.getByRole("dialog", { name: entry.anotherActive, exact: true }).getByRole("button", { name: "Usar 1 ponto" })).toBeEnabled();
    await page.keyboard.press("Escape");
    // O ponteiro continua sobre a outra ativa, cuja dica de hover pode cobrir o próximo ícone.
    await page.mouse.move(0, 0);
    await catalog.getByRole("button", { name: `Ver habilidade: ${entry.skill}`, exact: true }).click();
    await expect(page.getByRole("dialog", { name: entry.skill, exact: true }).getByRole("button", { name: "Usar 1 ponto" })).toBeEnabled();
    await page.keyboard.press("Escape");
  }

  const expeditions = page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mundo" });
  await expeditions.click();
  await page.getByRole("button", { name: "Iniciar atividade de Arqueiro" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await start.getByRole("combobox", { name: "Destino" }).selectOption("test-skills-fields");
  await start.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(start).toBeHidden();
  expect((await request.post(`${api}/test/clock`, { data: { advanceMs: 20 * 60_000 } })).ok()).toBe(true);

  await page.goto(`${archerPath}?aba=habilidades`);
  const report = page.getByRole("dialog", { name: "Resumo de atividades" });
  await report.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Ver habilidade: Disparo Preciso" }).click();
  await page.getByRole("dialog", { name: "Disparo Preciso", exact: true }).getByRole("button", { name: "Usar 1 ponto" }).click();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByRole("button", { name: "Ver habilidade: Disparo Preciso" })).toContainText("1/5");
  const configuration = page.getByRole("dialog", { name: "Configuração de combate", exact: true });
  await panel.getByRole("button", { name: "Configuração de combate" }).click();
  await configuration.getByRole("button", { name: "Editar configuração PvE" }).click();
  const editor = page.getByRole("dialog", { name: "Editar configuração PvE" });
  await expect(editor.getByText(/encerra a expedição em andamento/)).toBeVisible();
  await editor.getByRole("checkbox", { name: "Disparo Preciso" }).check();
  await editor.getByRole("button", { name: "Salvar configuração" }).click();
  await expect(editor).toBeHidden();
  await expect(configuration.getByRole("list", { name: "Prioridade das ações" })).toContainText("Disparo Preciso");
  await page.reload();
  await panel.getByRole("button", { name: "Configuração de combate" }).click();
  await expect(configuration.getByRole("list", { name: "Prioridade das ações" })).toContainText("Disparo Preciso");
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Redefinir habilidades" }).click();
  const reset = page.getByRole("dialog", { name: "Redefinir habilidades" });
  await expect(reset.getByText("25 de ouro", { exact: true })).toBeVisible();
  await reset.getByRole("button", { name: "Redefinir habilidades", exact: true }).click();
  await expect(reset).toBeHidden();
  await panel.getByRole("button", { name: "Configuração de combate" }).click();
  await expect(configuration.getByText("Nenhuma ação equipada no PvE.")).toBeVisible();
  await page.keyboard.press("Escape");
  await panel.getByRole("button", { name: "Ver habilidade: Disparo Preciso" }).click();
  await expect(page.getByRole("dialog", { name: "Disparo Preciso", exact: true }).getByRole("button", { name: "Usar 1 ponto" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expeditions.click();
  await page.getByRole("link", { name: "Ver expedição de Arqueiro" }).click();
  await expect(page.getByRole("heading", { name: "Última atividade" })).toBeVisible();
});
