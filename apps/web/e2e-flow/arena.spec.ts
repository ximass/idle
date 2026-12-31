import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { panelOf } from "../e2e/helpers";
import { submitRegister } from "./helpers";

test("salva o trio da arena, treina e reproduz o combate usando a API real", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("E-mail").fill(`arena-${randomUUID()}@example.test`);
  await page.getByLabel("Nome de usuário").fill(`u${randomUUID().replaceAll("-", "").slice(0, 12)}`);
  await page.getByLabel("Senha", { exact: true }).fill("uma frase longa para testar a arena");
  await submitRegister(page);
  await expect(page.getByRole("heading", { name: "Acampamento" })).toBeVisible();

  for (const className of ["Guerreiro", "Mago", "Clérigo"] as const) {
    await page.goto("/equipe");
    await panelOf(page).getByRole("button", { name: /Recrutar personagem/ }).first().click();
    const recruit = page.getByRole("dialog", { name: "Recrutar personagem" });
    await recruit.getByText(className, { exact: true }).click();
    await recruit.getByRole("button", { name: "Recrutar", exact: true }).click();
    await expect(page.getByRole("heading", { name: className })).toBeVisible();
  }

  await page.goto("/arena");
  const formation = page.getByRole("group", { name: "Posições do trio da arena" });
  await formation.getByLabel("Linha frontal").selectOption({ label: "Guerreiro, nível 1" });
  const area = page.getByRole("navigation", { name: "Área da arena" });
  await area.getByRole("button", { name: "Treino", exact: true }).click();
  await page.getByRole("group", { name: "Trio adversário" }).getByLabel("Nível dos adversários").fill("1");
  await page.getByRole("button", { name: "Salvar e treinar" }).click();
  const result = page.locator(".result");
  await expect(result.getByText(/Vitória|Derrota|Empate/)).toBeVisible();
  await area.getByRole("button", { name: "Treino", exact: true }).click();
  await expect(page.getByText(/Próximo treino em \d+ s\./)).toBeVisible();
  await area.getByRole("button", { name: "Histórico", exact: true }).click();
  await expect(page.getByRole("region", { name: "Treinos recentes" }).getByRole("listitem")).toHaveCount(1);

  await result.getByRole("link", { name: "Ver combate" }).click();
  await expect(page.getByRole("heading", { name: "Treino contra trio de referência" })).toBeVisible();
  await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await expect(stage.locator("canvas")).toBeVisible();
  await page.getByRole("button", { name: "Reproduzir", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pausar", exact: true })).toBeVisible();
  await page.getByLabel("Modo simplificado").check();
  const fighters = page.getByRole("region", { name: /Vitória|Derrota|Empate/ }).getByRole("list");
  await expect(fighters.getByRole("listitem")).toHaveCount(6);
  await expect(fighters.getByRole("listitem").first()).toContainText("Guerreiro");
  await expect(fighters.getByRole("listitem").last()).toContainText("de referência");

  // O treino não muda nível, experiência nem ouro.
  await page.goto("/equipe");
  const warrior = page.getByRole("main").getByRole("link", { name: /^Guerreiro/ });
  await expect(warrior.getByText("Nível 1", { exact: true })).toBeVisible();
});
