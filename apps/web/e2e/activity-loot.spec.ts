import type { Activity, ActivityResult } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity } from "./mock-api";

const ring = { definitionId: "copper-ring", definitionVersion: "inventory-test" };
const ringDetails = { slot: "ring" as const, classes: ["warrior" as const], minimumLevel: 4 };
const result: Partial<ActivityResult> = {
  loot: [{ itemId: "ancient-tusk-fragment", quantity: "28" }, { itemId: "minor-health-potion", quantity: "6" }],
  equipmentGrants: ["copper-ring", "copper-ring", "copper-ring"],
  equipmentDrops: [
    { ...ring, rarity: "common", quantity: 2, details: { ...ringDetails,
      modifiers: [{ kind: "flat", stat: "maxHp", amount: 10 }] } },
    { ...ring, rarity: "rare", quantity: 1, details: { ...ringDetails,
      modifiers: [{ kind: "flat", stat: "maxHp", amount: 13 }] } },
  ],
};

for (const mode of ["expedição", "dungeon"] as const) {
  test(`itens da ${mode} mostram raridade e abrem os detalhes`, async ({ page }) => {
    const state = populatedState();
    const current = runningActivity(ids.warrior, 60_000, result);
    const dungeon = mode === "dungeon";
    if (dungeon) {
      state.trioLocation = true;
      const warrior = state.characters.find(({ id }) => id === ids.warrior);
      if (!warrior) throw new Error("Personagem de referência ausente.");
      const archer = { ...warrior, id: "019ac9f0-0000-7000-8000-000000000013", classId: "archer" as const, slot: 3 };
      state.characters.push(archer);
      const party: NonNullable<Activity["party"]> = [
        { characterId: ids.warrior, position: "front", result: current.result },
        { characterId: ids.mage, position: "middle", result: current.result },
        { characterId: archer.id, position: "rear", result: current.result },
      ];
      state.activities = [{ ...current, locationId: "fang-den", runnerId: "pve-dungeon:fang-den:test", party }];
    } else {
      state.activities = [current];
    }
    await mockApi(page, state);
    await page.goto(dungeon ? `/dungeons/${current.id}` : `/expedicoes/${ids.warrior}`);

    await page.getByRole("button", { name: "Detalhes", exact: true }).click();
    await page.getByLabel("Ver detalhes").selectOption("result");
    await page.getByLabel("Seção do resultado").selectOption("loot");
    const list = page.getByRole("list", { name: "Itens obtidos" });
    const rare = list.getByRole("button", { name: "Anel de cobre Raro ×1" });
    await expect(list.getByRole("button", { name: "Anel de cobre Comum ×2" })).toBeVisible();
    const pagination = page.getByRole("navigation", { name: "Páginas de itens obtidos" });
    await pagination.getByRole("button", { name: "Próxima" }).click();
    await expectNoHorizontalOverflow(page);
    await capture(page, `itens-${mode}`);
    await rare.focus();
    await rare.press("Enter");
    const details = page.getByRole("dialog", { name: "Anel de cobre" });
    await expectAdaptiveDialog(page, details);
    await expect(details.getByText("Raro")).toBeVisible();
    await expect(details.getByText(/nível 4\+/)).toBeVisible();
    await expect(details.getByText(/\+13.*Vida máxima/)).toBeVisible();
    await capture(page, `item-raro-${mode}`);
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();
    await expect(rare).toBeFocused();

    await pagination.getByRole("button", { name: "Anterior" }).click();
    await list.getByRole("button", { name: /Fragmento de presa ancestral/ }).click();
    const material = page.getByRole("dialog", { name: "Fragmento de presa ancestral" });
    await expect(material.getByText("Material", { exact: true })).toBeVisible();
    await expect(material.getByText("28", { exact: true })).toBeVisible();
    await material.getByRole("button", { name: "Fechar" }).click();
    await list.getByRole("button", { name: /Poção de vida menor/ }).click();
    const potion = page.getByRole("dialog", { name: "Poção de vida menor" });
    await expect(potion.getByText("Consumível", { exact: true })).toBeVisible();
    await expect(potion.getByText("6", { exact: true })).toBeVisible();
  });
}
