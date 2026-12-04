import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:3012";

test("recruta as três classes novas e usa as habilidades com a API real", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`habilidades-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar habilidades");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await expect(page.getByRole("heading", { name: "Início" })).toBeVisible();

  const recruits = [
    { className: "Arqueiro", name: "Dara do Bosque", skill: "Disparo Preciso", passive: "Cadência", ultimate: "Flecha da Ruína" },
    { className: "Ladino", name: "Rui das Sombras", skill: "Ataque Furtivo", passive: "Toxicologia", ultimate: "Epidemia" },
    { className: "Paladino", name: "Bento da Aurora", skill: "Escudo Sagrado", passive: "Pureza", ultimate: "Bastião Sagrado" },
  ];
  let archerPath = "";
  for (const entry of recruits) {
    await page.goto("/equipe");
    await page.getByRole("button", { name: /Recrutar personagem/ }).first().click();
    const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
    await recruit.getByLabel("Nome").fill(entry.name);
    await recruit.getByText(entry.className, { exact: true }).click();
    await recruit.getByRole("button", { name: "Recrutar", exact: true }).click();
    await expect(page.getByRole("heading", { name: entry.name })).toBeVisible();
    if (entry.className === "Arqueiro") archerPath = new URL(page.url()).pathname;
    await page.getByRole("tab", { name: "Habilidades" }).click();
    await expect(page.getByRole("tabpanel").getByText(entry.skill, { exact: true })).toBeVisible();
    await expect(page.getByRole("tabpanel").getByText(entry.passive, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: `Aprender ${entry.ultimate}` })).toBeDisabled();
    await expect(page.getByRole("button", { name: `Aprender ${entry.skill}` })).toBeEnabled();
  }

  const expeditions = page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Expedições" });
  await expeditions.click();
  await page.getByRole("button", { name: "Iniciar atividade de Dara do Bosque" }).click();
  const start = page.getByRole("dialog", { name: "Iniciar atividade" });
  await start.getByText("Campos Verdes", { exact: true }).click();
  await start.getByRole("button", { name: "Iniciar atividade" }).click();
  await expect(start).toBeHidden();
  expect((await request.post(`${api}/test/clock`, { data: { advanceMs: 20 * 60_000 } })).ok()).toBe(true);

  await page.goto(`${archerPath}?aba=habilidades`);
  const report = page.getByRole("dialog", { name: "Resumo de atividades" });
  await report.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: "Aprender Disparo Preciso" }).click();
  await page.getByRole("dialog", { name: "Aprender Disparo Preciso" }).getByRole("button", { name: "Usar 1 ponto" }).click();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText(/Rank 1\/5/)).toBeVisible();
  await panel.getByRole("button", { name: "Editar configuração PvE" }).click();
  const editor = page.getByRole("dialog", { name: "Editar configuração PvE" });
  await expect(editor.getByText(/encerra a expedição em andamento/)).toBeVisible();
  await editor.getByRole("checkbox", { name: "Disparo Preciso" }).check();
  await editor.getByRole("button", { name: "Salvar configuração" }).click();
  await expect(editor).toBeHidden();
  await expect(panel.getByRole("list", { name: "Prioridade das ações" })).toContainText("Disparo Preciso");
  await page.reload();
  await expect(panel.getByRole("list", { name: "Prioridade das ações" })).toContainText("Disparo Preciso");
  await panel.getByRole("button", { name: "Redefinir habilidades" }).click();
  const reset = page.getByRole("dialog", { name: "Redefinir habilidades" });
  await expect(reset.getByText("25 de ouro", { exact: true })).toBeVisible();
  await reset.getByRole("button", { name: "Redefinir habilidades", exact: true }).click();
  await expect(reset).toBeHidden();
  await expect(panel.getByText("Nenhuma ação equipada no PvE.")).toBeVisible();
  await expect(panel.getByRole("button", { name: "Aprender Disparo Preciso" })).toBeEnabled();
  await expeditions.click();
  await page.getByRole("link", { name: "Ver expedição de Dara do Bosque" }).click();
  await expect(page.getByRole("heading", { name: "Última atividade" })).toBeVisible();
});
