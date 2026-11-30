import { type CharacterSkillProgress, pointResetRequest } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

test("redefinição de atributos mostra os pontos e o débito antes de confirmar", async ({ page }) => {
  const state = populatedState();
  const character = state.characters.find(({ id }) => id === ids.warrior);
  if (!character) throw new Error("Guerreiro ausente na fixture.");
  character.attributes.allocated.strength = 3;
  state.inventory.gold = "100";
  await mockApi(page, state);
  const quote = "a".repeat(64);
  await page.route(`**/api/characters/${ids.warrior}/resets/attributes`, (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: { quote, points: 3, goldCost: "26", goldBalance: state.inventory.gold, affectsPve: true } });
    }
    expect(pointResetRequest.parse(route.request().postDataJSON())).toEqual({ quote });
    expect(route.request().headers()["idempotency-key"]).toMatch(/^[a-f0-9-]{36}$/);
    character.attributes.allocated.strength = 0;
    character.attributes.availablePoints = 6;
    state.inventory.gold = "74";
    return route.fulfill({ status: 204 });
  });

  await page.goto(`/equipe/${ids.warrior}`);
  const panel = page.getByRole("tabpanel");
  await panel.getByRole("button", { name: "Redefinir atributos" }).click();
  const dialog = page.getByRole("dialog", { name: "Redefinir atributos" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog.getByText("26 de ouro")).toBeVisible();
  await expect(dialog.getByText("100 de ouro")).toBeVisible();
  await expect(dialog.getByText(/expedição em andamento/)).toBeVisible();
  await capture(page, "06-redefinir-atributos");
  await dialog.getByRole("button", { name: "Redefinir atributos" }).click();
  await expect(dialog).toBeHidden();
  await expect(panel.getByText("6 pontos livres", { exact: true })).toBeVisible();
  await expect(panel.getByRole("button", { name: "Redefinir atributos" })).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("redefinição de habilidades atualiza a cotação e pede nova confirmação após conflito", async ({ page }) => {
  const state = populatedState();
  const character = state.characters.find(({ id }) => id === ids.mage);
  if (!character) throw new Error("Mago ausente na fixture.");
  const progress: CharacterSkillProgress = {
    availablePoints: 1,
    skills: [{ id: "fireball", name: "Bola de Fogo", kind: "active", specializationId: "fire", requiredLevel: 1, rank: 1 }],
  };
  await mockApi(page, state);
  const path = `**/api/characters/${ids.mage}`;
  await page.route(path, (route) => route.fulfill({ json: { ...character, builds: [] } }));
  await page.route(`${path}/skills`, (route) => route.fulfill({ json: progress }));
  const firstQuote = "a".repeat(64);
  const secondQuote = "b".repeat(64);
  let changed = false;
  state.inventory.gold = "5";
  await page.route(`${path}/resets/skills`, (route) => {
    if (route.request().method() === "GET") {
      return route.fulfill({ json: {
        quote: changed ? secondQuote : firstQuote, points: changed ? 2 : 1,
        goldCost: changed ? "30" : "25", goldBalance: state.inventory.gold, affectsPve: true,
      } });
    }
    const { quote } = pointResetRequest.parse(route.request().postDataJSON());
    if (quote === firstQuote) {
      changed = true;
      return route.fulfill({ status: 409, json: { statusCode: 409, message: "Os pontos mudaram. Revise a nova cotação." } });
    }
    expect(quote).toBe(secondQuote);
    progress.availablePoints = 2;
    progress.skills = progress.skills.map((skill) => ({ ...skill, rank: 0 }));
    state.inventory.gold = "70";
    return route.fulfill({ status: 204 });
  });

  await page.goto(`/equipe/${ids.mage}?aba=habilidades`);
  const panel = page.getByRole("tabpanel");
  const trigger = panel.getByRole("button", { name: "Redefinir habilidades" });
  const dialog = page.getByRole("dialog", { name: "Redefinir habilidades" });
  const confirm = dialog.getByRole("button", { name: "Redefinir habilidades" });
  await trigger.click();
  await expect(dialog.getByText("Ouro insuficiente para redefinir os pontos.")).toBeVisible();
  await expect(confirm).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancelar" }).click();

  state.inventory.gold = "100";
  await trigger.click();
  await expectAdaptiveDialog(page, dialog);
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(dialog.getByText("Os pontos mudaram. Revise a nova cotação.")).toBeVisible();
  await dialog.getByRole("button", { name: "Atualizar cotação" }).click();
  await expect(dialog.getByText("30 de ouro")).toBeVisible();
  await expect(dialog.getByText(/configurações PvE e PvP serão esvaziadas/)).toBeVisible();
  await capture(page, "06-redefinir-habilidades");
  await confirm.click();
  await expect(dialog).toBeHidden();
  await expect(panel.getByText("2 pontos de habilidade")).toBeVisible();
  await expect(trigger).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});
