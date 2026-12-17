import type { EquipmentInstance } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

type Slot = "head" | "chest" | "legs" | "feet" | "main-hand" | "off-hand";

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
  const portrait = page.getByRole("img", { name: "Visual de Mago" });
  for (const layer of ["mage", "armor/arcane-hat--mage", "armor/linen-robe--mage", "armor/linen-trousers--mage", "armor/linen-sandals", "armor/linen-sandals-far"]) {
    await expect(portrait.locator(`[data-layer="${layer}"]`), layer).toBeVisible();
  }
  await expectNoHorizontalOverflow(page);
  await capture(page, "07-personagem-armadura-tecido");

  const head = page.getByRole("button", { name: /Cabeça\s*Chapéu arcano/ });
  await expect(head.locator('[data-item-art="arcane-hat"]')).toBeVisible();
  const hat = portrait.locator('[data-layer="armor/arcane-hat--mage"]');
  await expect(hat).toHaveAttribute("src", /arcane-hat--mage|^data:image\/png;base64,/);
  await head.click();
  await page.getByRole("dialog", { name: "Cabeça" }).getByRole("button", { name: "Remover" }).click();
  await expect(portrait.locator('[data-layer="armor/arcane-hat--mage"]')).toHaveCount(0);
  await expect(portrait.locator('[data-layer="armor/linen-robe--mage"]')).toBeVisible();

  await page.goto(`/equipe/${ids.warrior}?aba=equipamento`);
  const warrior = page.getByRole("img", { name: "Visual de Guerreiro" });
  for (const layer of ["armor/battle-helm--warrior", "armor/battle-cuirass--warrior", "armor/chainmail-leggings--warrior", "armor/iron-greaves"]) {
    await expect(warrior.locator(`[data-layer="${layer}"]`), layer).toBeVisible();
  }
  await expect(page.getByRole("list", { name: "Espaços de equipamento" }).locator('[data-item-art="iron-greaves"]')).toBeVisible();
  await capture(page, "07-personagem-armadura-pesada");
});

test("equipamentos encaixados nas seis silhuetas, sem sair da ficha", async ({ page }, info) => {
  const state = populatedState();
  const [hero] = state.characters;
  if (!hero) throw new Error("Fixture sem corpo.");
  await mockApi(page, state);
  const kits = [
    ["warrior","Guerreiro","battle-helm","battle-cuirass","chainmail-leggings","iron-greaves","tuskbreaker-axe","wooden-shield"],
    ["paladin","Paladino","consecrated-helm","consecrated-mail","chainmail-leggings","iron-greaves","oathkeeper-mace","wooden-shield"],
    ["archer","Arqueiro","scout-hood","scout-jerkin","leather-trousers","leather-boots","oakheart-longbow","leather-quiver"],
    ["mage","Mago","arcane-hat","arcane-robe","linen-trousers","linen-sandals","emberheart-staff","enchanted-grimoire"],
    ["rogue","Ladino","shadow-mask","shadow-vest","leather-trousers","leather-boots","fang-stiletto","poison-pouch"],
    ["cleric","Clérigo","devout-mitre","devout-vestments","linen-trousers","linen-sandals","pilgrim-staff","enchanted-grimoire"],
  ] as const;
  const slots = ["head","chest","legs","feet","main-hand","off-hand"] as const;
  for (const [classId, name, head, chest, legs, feet, weapon, secondary] of kits) {
    state.characters = [{ ...hero, classId }];
    state.inventory = { ...state.inventory, equipment: [head,chest,legs,feet,weapon,secondary].map((id,index) =>
      piece(index+1,id,slots[index] ?? "head",hero.id)) };
    await page.goto(`/equipe/${hero.id}?aba=equipamento`);
    const portrait = page.getByRole("img", { name: `Visual de ${name}` });
    for (const item of [`armor/${head}--${classId}`, `armor/${chest}--${classId}`, `armor/${legs}--${classId}`, `armor/${feet}`, weapon, secondary]) {
      await expect(portrait.locator(`[data-layer="${item}"]`), item).toBeVisible();
    }
    await expect.poll(() => portrait.locator("img").evaluateAll((images) =>
      images.every((image) => image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0)), { message: classId }).toBe(true);
    await expectNoHorizontalOverflow(page);
    if (info.project.name === "desktop-1440" || info.project.name === "mobile-320") {
      await portrait.locator("..").screenshot({ path: info.outputPath(`encaixe-${classId}.png`), scale: "css" });
    }
  }
});
