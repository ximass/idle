import type { EquipmentInstance } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

type Slot = "head" | "chest" | "legs" | "feet";

function piece(index: number, definitionId: string, slot: Slot, wearer: string): EquipmentInstance {
  return {
    id: `019ac9f0-0000-7000-8000-0000000001${String(index).padStart(2, "0")}`, definitionId,
    definitionVersion: "inventory-0.1.0-experimental.6", rarity: "common", enhancementLevel: 0, slot,
    classes: ["warrior", "archer", "mage", "rogue", "cleric", "paladin"], minimumLevel: 1, modifiers: [],
    equipped: { characterId: wearer, slot },
  };
}

function dressedState() {
  const state = populatedState();
  // Botas de treino do Guerreiro saem para dar lugar às grevas.
  const equipment = state.inventory.equipment.filter(({ id }) => id !== ids.boots);
  state.inventory = {
    ...state.inventory,
    equipment: [
      ...equipment,
      piece(1, "arcane-hat", "head", ids.mage), piece(2, "linen-robe", "chest", ids.mage),
      piece(3, "linen-trousers", "legs", ids.mage), piece(4, "linen-sandals", "feet", ids.mage),
      piece(5, "battle-helm", "head", ids.warrior), piece(6, "battle-cuirass", "chest", ids.warrior),
      piece(7, "chainmail-leggings", "legs", ids.warrior), piece(8, "iron-greaves", "feet", ids.warrior),
    ],
  };
  return state;
}

test("a armadura equipada aparece sobre o corpo e sai ao remover", async ({ page }) => {
  await mockApi(page, dressedState());
  await page.goto(`/equipe/${ids.mage}?aba=equipamento`);
  const portrait = page.getByRole("img", { name: "Visual de Lyra" });
  for (const layer of ["mage", "armor/arcane-hat--mage", "armor/linen-robe--mage", "armor/linen-trousers--mage", "armor/linen-sandals", "armor/linen-sandals-far"]) {
    await expect(portrait.locator(`[data-layer="${layer}"]`), layer).toBeVisible();
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "07-personagem-armadura-tecido");

  await page.getByRole("button", { name: /Cabeça\s*Chapéu arcano/ }).click();
  await page.getByRole("dialog", { name: "Cabeça" }).getByRole("button", { name: "Remover" }).click();
  await expect(portrait.locator('[data-layer="armor/arcane-hat--mage"]')).toHaveCount(0);
  await expect(portrait.locator('[data-layer="armor/linen-robe--mage"]')).toBeVisible();

  await page.goto(`/equipe/${ids.warrior}?aba=equipamento`);
  const warrior = page.getByRole("img", { name: "Visual de Aldric Pedraferro" });
  for (const layer of ["armor/battle-helm--warrior", "armor/battle-cuirass--warrior", "armor/chainmail-leggings--warrior", "armor/iron-greaves"]) {
    await expect(warrior.locator(`[data-layer="${layer}"]`), layer).toBeVisible();
  }
  await capture(page, "07-personagem-armadura-pesada");
});
