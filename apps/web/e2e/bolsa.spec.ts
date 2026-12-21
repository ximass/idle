import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

test("ficha: equipa a instância escolhida na segunda página e reabre na primeira", async ({ page }) => {
  const state = populatedState();
  const base = state.inventory.equipment.find((item) => item.id === ids.bootsSpare);
  if (!base) throw new Error("Fixture sem botas livres.");
  const extras = Array.from({ length: 8 }, (_, index) => ({
    ...base, id: `019ac9ef-0000-7000-8000-${String(100 + index).padStart(12, "0")}`,
  }));
  state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, ...extras] };
  await mockApi(page, state);
  await page.goto(`/equipe/${ids.mage}?aba=equipamento`);
  await page.getByRole("button", { name: /Pés.*Vazio/ }).click();
  const dialog = page.getByRole("dialog", { name: "Pés" });
  const pager = dialog.getByRole("navigation", { name: "Paginação dos equipamentos livres" });
  const choices = dialog.getByRole("button", { name: "Equipar", exact: true });
  await expect(choices).toHaveCount(8);
  await pager.getByRole("button", { name: /próxima/i }).click();
  await expect(choices).toHaveCount(1);
  await expectNoHorizontalOverflow(page);
  await choices.click();
  await expect(dialog).toBeHidden();
  expect(state.inventory.equipment.find((item) => item.equipped?.characterId === ids.mage && item.slot === "feet")?.id).toBe(extras[7]?.id);
  await page.getByRole("button", { name: /Pés.*Botas de treino/ }).click();
  await expect(pager).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Trocar por este" })).toHaveCount(8);
});

test("bolsa: percorre páginas, abre um item da última e reinicia ao filtrar ou reordenar", async ({ page }) => {
  const state = populatedState();
  const extra = Array.from({ length: 43 }, (_, index) => ({
    id: `019ac9ee-0000-7000-8000-${String(index).padStart(12, "0")}`,
    definitionId: "removed-sword", definitionVersion: "inventory-9.9.9",
    rarity: "rare" as const, enhancementLevel: 0, equipped: null,
  }));
  state.inventory = { ...state.inventory, unavailableEquipment: extra };
  await mockApi(page, state);
  await page.goto("/inventario");
  const grid = page.getByRole("list", { name: "Itens na bolsa" });
  const cards = grid.getByRole("button");
  const pager = page.getByRole("navigation", { name: "Paginação da bolsa" });
  const previous = pager.getByRole("button", { name: /anterior/i });
  const next = pager.getByRole("button", { name: /próxima/i });
  await expect(cards).toHaveCount(24);
  await expect(page.getByText("51 itens encontrados")).toBeVisible();
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(cards).toHaveCount(24);
  await next.click();
  await expect(cards).toHaveCount(3);
  await expect(next).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "bolsa-paginada");
  const tusks = grid.getByRole("button", { name: /Presa de javali/ });
  await tusks.click();
  await expect(page.getByRole("dialog", { name: "Presa de javali" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tusks).toBeVisible();
  await previous.click();
  await expect(cards).toHaveCount(24);
  await page.getByRole("combobox", { name: "Ordenar equipamentos" }).selectOption("rarity");
  await expect(previous).toBeDisabled();
  await expect(cards.first()).toHaveAccessibleName(/Item indisponível/);
  await next.click();
  await page.getByRole("combobox", { name: "Raridade" }).selectOption("rare");
  await expect(previous).toBeDisabled();
  await next.click();
  await expect(cards).toHaveCount(19);
  await page.getByText("Materiais", { exact: true }).click();
  await expect(page.getByText("Nenhum item corresponde aos filtros selecionados.")).toBeVisible();
  await expect(pager).toHaveCount(0);
  await page.getByRole("combobox", { name: "Raridade" }).selectOption("all");
  await expect(cards).toHaveCount(2);
  await expect(pager).toHaveCount(0);
});

test("bolsa: grade de espaços compactos, quantidade e detalhes acessíveis", async ({ page }) => {
  await mockApi(page, populatedState());
  await page.goto("/inventario");

  const bag = page.getByRole("list", { name: "Itens na bolsa" });
  const sword = bag.getByRole("button", { name: /Espada de treino Comum.*Com Guerreiro/ });
  const tusks = bag.getByRole("button", { name: /Presa de javali 14 unidades/ });
  await expect(bag.getByRole("button")).toHaveCount(8);
  await expect(sword.getByText("Comum")).toBeVisible();
  await expect(sword.getByText("Equipado", { exact: true })).toBeVisible();
  await expect(tusks.getByText("×14", { exact: true })).toBeVisible();
  await expectNoHorizontalOverflow(page);

  const boxes = await Promise.all(
    (await bag.getByRole("button").all()).slice(0, 3).map((button) => button.boundingBox()),
  );
  const [first, second, third] = boxes;
  if (!first || !second || !third) throw new Error("Espaços da bolsa não foram desenhados.");
  expect(second.y).toBe(first.y);
  expect(third.y).toBe(first.y);
  expect(first.height).toBeLessThan(144);
  await capture(page, "bolsa-espacos");

  await sword.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Espada de treino" });
  await expectAdaptiveDialog(page, dialog);
  await expect(dialog).toContainText("Guerreiro");
});
