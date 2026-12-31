import { expect, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState } from "./mock-api";

test("equipamento: a nova arte é a mesma na Bolsa, no espaço, no diálogo e na camada equipada", async ({ page }) => {
  const state = populatedState();
  const base = state.inventory.equipment.find((gear) => gear.id === ids.sword);
  if (!base) throw new Error("Fixture de equipamento ausente.");
  state.inventory = {
    ...state.inventory,
    equipment: [...state.inventory.equipment, {
      ...base,
      id: "019ac9f0-0000-7000-8000-000000000026",
      definitionId: "wooden-shield",
      slot: "off-hand",
      equipped: { characterId: ids.warrior, slot: "off-hand" },
    }],
  };
  await mockApi(page, state);
  await page.goto("/inventario");
  const bag = page.getByRole("list", { name: "Itens na bolsa" });
  const shieldTile = bag.getByRole("button", { name: /Escudo de madeira.*Comum.*Com Guerreiro/ });
  const icon = shieldTile.locator('[data-item-art="wooden-shield"]');
  await expect(icon).toHaveAttribute("alt", "");
  await expect(icon).toHaveJSProperty("naturalWidth", 13);
  const artSource = await icon.getAttribute("src");
  if (artSource === null) throw new Error("Escudo sem textura.");
  await expect(shieldTile).toContainText("Equipado");
  await capture(page, "64-itens-v2-bolsa");

  await shieldTile.click();
  const detail = page.getByRole("dialog", { name: "Escudo de madeira" });
  await expectAdaptiveDialog(page, detail);
  // A comparação com os heróis repete a peça em uso: a arte principal é a da ficha do item.
  await expect(detail.getByTestId("item-summary").locator('[data-item-art="wooden-shield"]')).toHaveAttribute("src", artSource);
  await expect(detail.getByTestId("item-summary").getByText("Comum", { exact: true })).toBeVisible();

  await page.goto(`/equipe/${ids.warrior}?aba=equipamento`);
  const portrait = page.getByRole("img", { name: "Visual de Guerreiro" });
  const shieldLayer = portrait.locator('[data-layer="wooden-shield"]');
  const slots = page.getByRole("list", { name: "Espaços de equipamento" });
  const offHand = slots.getByRole("button", { name: /Mão secundária.*Escudo de madeira/ });
  await expect(shieldLayer).toHaveAttribute("src", artSource);
  await expect(offHand.locator('[data-item-art="wooden-shield"]')).toHaveAttribute("src", artSource);
  await capture(page, "65-itens-v2-equipados");

  await offHand.click();
  const slotDialog = page.getByRole("dialog", { name: "Mão secundária" });
  await expect(slotDialog.getByRole("region", { name: "Equipado agora" }).locator('[data-item-art="wooden-shield"]')).toHaveAttribute("src", artSource);
  await slotDialog.getByRole("button", { name: "Remover", exact: true }).click();
  await expect(shieldLayer).toHaveCount(0);
  const blankOffHand = slots.getByRole("button", { name: /Mão secundária.*Vazio/ });
  await expect(blankOffHand.locator("[data-item-art]")).toHaveCount(0);
  await expect(blankOffHand.locator("svg")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});

test("equipamento: arma avançada, anel e colar têm artes próprias na Bolsa e na ficha", async ({ page }) => {
  const state = populatedState();
  const staff = state.inventory.equipment.find((item) => item.id === ids.staff);
  if (!staff) throw new Error("Fixture de equipamento ausente.");
  state.inventory = {
    ...state.inventory,
    equipment: [
      ...state.inventory.equipment.map((item) => item.id === staff.id ? { ...item, definitionId: "runed-staff" } : item),
      {
        ...staff, id: "019ac9f0-0000-7000-8000-000000000070", definitionId: "heartwood-ring", slot: "ring", rarity: "rare",
        equipped: { characterId: ids.mage, slot: "ring" },
      },
      {
        ...staff, id: "019ac9f0-0000-7000-8000-000000000071", definitionId: "moonlit-pendant", slot: "neck", rarity: "uncommon",
        equipped: { characterId: ids.mage, slot: "neck" },
      },
    ],
  };
  await mockApi(page, state);
  await page.goto("/inventario");
  const bag = page.getByRole("list", { name: "Itens na bolsa" });
  const sources = new Map<string, string>();
  for (const [id, label, width] of [
    ["runed-staff", /Cajado rúnico/, 25],
    ["heartwood-ring", /Anel de Cerne.*Raro/i, 20],
    ["moonlit-pendant", /Pendente do Luar.*Incomum/i, 20],
  ] as const) {
    const art = bag.getByRole("button", { name: label }).locator(`[data-item-art="${id}"]`);
    await expect(art).toHaveJSProperty("naturalWidth", width);
    const src = await art.getAttribute("src");
    if (src === null) throw new Error(`Arte não exibida: ${id}`);
    sources.set(id, src);
  }
  expect(new Set(sources.values()).size).toBe(3);
  await page.goto(`/equipe/${ids.mage}?aba=equipamento`);
  const slots = page.getByRole("list", { name: "Espaços de equipamento" });
  for (const [id, src] of sources) {
    await expect(slots.locator(`[data-item-art="${id}"]`)).toHaveAttribute("src", src);
  }
  const staffSource = sources.get("runed-staff");
  if (staffSource === undefined) throw new Error("Arte de cajado não exibida.");
  await expect(slots.locator('[data-item-art="runed-staff"]')).toHaveCSS("height", "24px");
  await expect(page.getByRole("img", { name: "Visual de Mago" }).locator('[data-layer="runed-staff"]')).toHaveAttribute("src", staffSource);
  await expectNoHorizontalOverflow(page);
  await capture(page, "66-itens-v2-avancados");
});
