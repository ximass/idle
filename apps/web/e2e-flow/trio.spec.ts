import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:3012";

test("abre o combate da dungeon e renova o trio usando a API real", async ({ page, request }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`trio-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar a formação");
  await page.getByRole("button", { name: "Criar conta" }).last().click();
  await expect(page.getByRole("heading", { name: "Início" })).toBeVisible();

  for (const [className, name] of [["Arqueiro", "Dara do Bosque"], ["Mago", "Ari da Torre"], ["Ladino", "Rui das Sombras"]] as const) {
    await page.goto("/equipe");
    await page.getByRole("button", { name: /Recrutar personagem/ }).first().click();
    const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
    await recruit.getByLabel("Nome").fill(name);
    await recruit.getByText(className, { exact: true }).click();
    await recruit.getByRole("button", { name: "Recrutar", exact: true }).click();
    await expect(page.getByRole("heading", { name })).toBeVisible();
  }

  await page.getByRole("navigation", { name: "Principal" }).getByRole("link", { name: "Expedições" }).click();
  await page.getByRole("button", { name: "Entrar na dungeon" }).click();
  const start = page.getByRole("dialog", { name: "Covil das Presas" });
  await start.getByRole("button", { name: /Mover .*Linha frontal/ }).click();
  await start.getByRole("button", { name: /Mover Rui das Sombras, Retaguarda/ }).click();
  await start.getByRole("button", { name: "Entrar na dungeon" }).click();
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
  const dungeonUrl = page.url().replace(/#.*$/, "");
  await expect(page.getByRole("list", { name: "Formação do trio" }).getByRole("listitem").first()).toContainText("Rui das Sombras");

  expect((await request.post(`${api}/test/clock`, { data: { advanceMs: 90_000 } })).ok()).toBe(true);
  await page.getByRole("button", { name: "Sincronizar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Sincronizar", exact: true })).toBeEnabled();
  await expect(page.getByText("A dungeon não concede experiência.")).toBeVisible();
  await expect(page.getByRole("term").filter({ hasText: "Runs concluídas" })).toBeVisible();
  await page.getByRole("link", { name: "Ver último combate" }).click();
  await expect(page).toHaveURL(`${dungeonUrl}/combate`);
  await expect(page.getByRole("heading", { name: "Combate em trio" })).toBeVisible();
  await page.getByLabel("Modo simplificado").check();
  const fighters = page.getByRole("region", { name: /Vitória|Derrota|Empate/ }).getByRole("list");
  await expect(fighters.getByRole("listitem")).toHaveCount(6);
  await expect(fighters.getByRole("listitem").first()).toContainText("Rui das Sombras");

  await page.getByRole("link", { name: "Voltar à dungeon" }).click();
  await expect(page).toHaveURL(dungeonUrl);
  await page.getByRole("button", { name: "Parar atividade" }).click();
  const stop = page.getByRole("dialog", { name: "Parar a atividade?" });
  await stop.getByRole("button", { name: "Parar atividade" }).click();
  await expect(stop).toBeHidden();
  await page.getByRole("main").getByRole("link", { name: "Expedições", exact: true }).click();
  await expect(page.getByText("Atividade interrompida", { exact: true })).toHaveCount(3);
  await page.getByRole("button", { name: "Iniciar atividades livres" }).click();
  await page.getByRole("button", { name: "Renovar trio" }).click();
  await expect(page).toHaveURL(/\/dungeons\/[^/]+#campo-de-batalha$/);
});
