import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { panelOf } from "../e2e/helpers";
import { submitRegister, syncNow } from "./helpers";

const api = "http://127.0.0.1:3012";

test("abre o combate da dungeon e renova o trio usando a API real", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`trio-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar a formação");
  await submitRegister(page);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  for (const className of ["Arqueiro", "Mago", "Ladino"] as const) {
    await page.goto("/equipe");
    await panelOf(page).getByRole("button", { name: /Recrutar personagem/ }).first().click();
    const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
    await recruit.getByText(className, { exact: true }).click();
    await recruit.getByRole("button", { name: "Recrutar", exact: true }).click();
    await expect(page.getByRole("heading", { name: className })).toBeVisible();
  }

  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Mundo" }).click();
  await page.getByRole("button", { name: "Entrar na dungeon" }).click();
  const start = page.getByRole("dialog", { name: "Covil das Presas" });
  await start.getByRole("button", { name: /Mover .*Linha frontal/ }).click();
  await start.getByRole("button", { name: /Mover Ladino, Retaguarda/ }).click();
  await start.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
  const dungeonUrl = page.url().replace(/#.*$/, "");

  // Ao vivo, o trio está no mapa do Covil, sala a sala.
  const live = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(live.locator("[data-field='fang-den'] canvas")).toBeVisible();
  await expect(live.getByText(/^Sala [1-4] de 4/)).toBeVisible({ timeout: 20_000 });
  await expect(live.getByRole("heading", { name: /^(Onda \d de 2|Dungeon concluída)$/ })).toBeVisible({ timeout: 30_000 });

  expect((await request.post(`${api}/test/clock`, { data: { advanceMs: 90_000 } })).ok()).toBe(true);
  await syncNow(page);
  await expect(page.getByTestId("sync-stamp").filter({ visible: true }).first()).toHaveText(/^Atualizado /);
  await page.getByRole("button", { name: "Detalhes", exact: true }).click();
  await expect(page.getByRole("list", { name: "Formação do trio" }).getByRole("listitem").first()).toContainText("Ladino");
  await page.getByRole("combobox", { name: "Ver detalhes" }).selectOption({ label: "Resultado confirmado" });
  await expect(page.getByText("A dungeon não concede experiência.")).toBeVisible();
  await expect(page.getByRole("term").filter({ hasText: "Runs concluídas" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Replay do último combate" }).click();
  await expect(page).toHaveURL(`${dungeonUrl}/combate`);
  await expect(page.getByRole("heading", { name: "Combate em trio" })).toBeVisible();
  await expect(page.locator("[data-field='fang-den'] canvas")).toBeVisible();
  await page.getByLabel("Modo simplificado").check();
  // A vitória na etapa final aparece como "Dungeon concluída" (dungeonCleared); o resultado depende da semente.
  const fighters = page.getByRole("region", { name: /Vitória|Dungeon concluída|Derrota|Empate/ }).getByRole("list");
  // Uma linha por herói; os inimigos aparecem um a um ou resumidos, conforme a sala tenha ondas.
  for (const hero of ["Ladino", "Mago", "Arqueiro"]) await expect(fighters.getByRole("listitem").filter({ hasText: `${hero}:` })).toHaveCount(1);
  await expect.poll(() => fighters.getByRole("listitem").count()).toBeGreaterThan(3);
  await expect(fighters.getByRole("listitem").filter({ hasText: /Inimigos derrotados: \d+/ })).toHaveCount(1);
  await expect(fighters.getByRole("listitem").first()).toContainText("Ladino");

  await page.getByRole("link", { name: "Voltar à dungeon" }).click();
  await expect(page).toHaveURL(dungeonUrl);
  await page.getByRole("button", { name: "Parar atividade" }).click();
  const stop = page.getByRole("dialog", { name: "Parar a atividade?" });
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();
  // O painel Mundo lista os três integrantes encerrados e oferece a renovação coletiva.
  await page.getByRole("navigation", { name: "Principal" }).filter({ visible: true }).getByRole("link", { name: "Mundo" }).click();
  const expeditions = panelOf(page);
  await expect(expeditions.getByText("Atividade interrompida", { exact: true })).toHaveCount(3);
  await expeditions.getByRole("button", { name: "Iniciar atividades livres" }).click();
  await page.getByRole("button", { name: "Renovar trio" }).click();
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
});
