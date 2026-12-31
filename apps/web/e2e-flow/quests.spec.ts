import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { panelOf } from "../e2e/helpers";
import { submitRegister } from "./helpers";

/**
 * Missões com API e banco reais (M4.06.e3): um jogador novo recruta o primeiro personagem, a missão "Primeiro herói" fica
 * pronta, ele a reivindica pelo cartão da tela Acampamento e vê o ouro subir; a próxima missão da cadeia passa a ser a atual.
 */
test("recruta o primeiro herói e reivindica a primeira missão", async ({ page }) => {
  const username = `q${randomUUID().replaceAll("-", "").slice(0, 10)}`;
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`${username}-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(username);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar as missões");
  await submitRegister(page);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  // Sem personagem, a primeira missão está ativa, sem botão de recompensa.
  await page.getByText("Diário de missões", { exact: true }).click();
  const card = page.getByRole("region", { name: "Missões" });
  await expect(card.getByTestId("quests-summary")).toHaveText("0 de 10 concluídas");
  await expect(card.getByRole("heading", { name: "Primeiro herói" })).toBeVisible();
  await expect(card.getByTestId("quest-progress")).toHaveText("Progresso: 0/1");
  await expect(card.getByRole("button", { name: "Receber recompensa" })).toHaveCount(0);

  await card.getByRole("link", { name: "Ir para Heróis" }).click();
  await expect(page).toHaveURL(/\/equipe$/);
  await panelOf(page).getByRole("button", { name: /Recrutar personagem/ }).first().click();
  const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
  await recruit.getByText("Guerreiro", { exact: true }).click();
  await recruit.getByRole("button", { name: "Recrutar", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Guerreiro" })).toBeVisible();

  await page.goto("/");
  await page.getByText("Diário de missões", { exact: true }).click();
  const gold = page.getByRole("banner").locator("p", { hasText: "Ouro:" });
  await expect(gold).toBeVisible();
  const amount = async () => Number(((await gold.textContent()) ?? "").replace(/\D/g, ""));
  const before = await amount();

  await expect(card.getByTestId("quest-progress")).toHaveText("Progresso: 1/1");
  await card.getByRole("button", { name: "Receber recompensa" }).click();
  const dialog = page.getByRole("dialog", { name: "Receber recompensa" });
  await expect(dialog.getByRole("list", { name: "Recompensa" })).toContainText("Ouro×50");
  await expect(dialog.getByRole("list", { name: "Recompensa" })).toContainText("Poção de vida menor×5");
  await dialog.getByRole("button", { name: "Confirmar recebimento" }).click();
  await expect(dialog).toBeHidden();

  await expect(card.getByTestId("quest-notice")).toHaveText("Recompensa recebida: 50 de ouro, 5 × Poção de vida menor.");
  await expect(card.getByTestId("quests-summary")).toHaveText("1 de 10 concluídas");
  await expect(card.getByRole("heading", { name: "A primeira expedição" })).toBeVisible();
  await expect(card.getByRole("link", { name: "Ir para o Mundo" })).toHaveAttribute("href", "/expedicoes");
  await expect.poll(amount).toBe(before + 50);

  // O servidor confirma depois de recarregar: a recompensa é única e o saldo permanece.
  await page.reload();
  await page.getByText("Diário de missões", { exact: true }).click();
  await expect(page.getByRole("region", { name: "Missões" }).getByTestId("quests-summary")).toHaveText("1 de 10 concluídas");
  await expect.poll(amount).toBe(before + 50);
});
