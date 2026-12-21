import { type ActivityDrop, type EquipmentInstance, encounterScene } from "@medieval-rpg/contracts";
import { expect, type Page, test } from "@playwright/test";
import { capture, expectAdaptiveDialog, expectNoHorizontalOverflow, isSheetLayout } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay } from "./mock-api";

const actualId = "019ad100-0000-7000-8000-000000000018";
const anotherId = "019ad100-0000-7000-8000-000000000019";
const movementId = "019ad100-0000-7000-8000-000000000020";
const cropId = "019ad100-0000-7000-8000-000000000021";

async function openHistory(page: Page) {
  // O HUD fica atrás do painel em tela cheia (celular): volta ao jogo antes de abrir o histórico.
  const back = page.getByRole("button", { name: "Voltar ao jogo" });
  const drops = page.getByRole("button", { name: "Ver drops", exact: true });
  if (isSheetLayout(page)) {
    await expect(back.or(drops).first()).toBeVisible();
    if (await back.isVisible()) await back.click();
  }
  await drops.click();
  const modal = page.getByRole("dialog", { name: "Drops recentes" });
  await expectAdaptiveDialog(page, modal);
  return modal;
}

test("paginação dos drops recentes permite percorrer as 30 recompensas confirmadas", async ({ page }) => {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 6000);
  state.drops = Array.from({ length: 30 }, (_, index) => ({
    id: `019ad100-0000-7000-8000-${String(index + 1).padStart(12, "0")}`,
    kind: "stack", itemId: "wolf-pelt", quantity: String(index + 1), activityId: run.id,
    locationId: "green-fields", recordedAt: new Date(Date.UTC(2026, 0, 1, 12) - index * 1000).toISOString(),
  }));
  await mockApi(page, state);
  await page.goto("/expedicoes");
  const modal = await openHistory(page);
  const navigation = modal.getByRole("navigation", { name: "Páginas dos drops recentes" });
  const entries = modal.getByRole("list", { name: "Últimos drops" }).getByRole("listitem");
  for (let index = 0; index < 4; index++) {
    await expect(entries).toHaveCount(index === 3 ? 6 : 8);
    await expect(entries.first()).toContainText(`×${index * 8 + 1}`);
    if (index < 3) await navigation.getByRole("button", { name: "Próxima" }).click();
  }
  await expect(entries.last()).toContainText("×30");
  await expect(navigation.getByRole("button", { name: "Próxima" })).toBeDisabled();
  await expectNoHorizontalOverflow(page);
  await capture(page, "drops-pagina-4");
  await navigation.getByRole("button", { name: "Anterior" }).click();
  await expect(entries.first()).toContainText("×17");
});

test("o drop compara a instância exata e leva à ficha sem equipar", async ({ page }) => {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 6000);
  const candidate: EquipmentInstance = {
    id: actualId, rarity: "rare", definitionId: "iron-axe", definitionVersion: "inventory-0.1.0-experimental.2",
    classes: ["warrior"], slot: "main-hand", minimumLevel: 4,
    modifiers: [{ kind: "flat", stat: "physicalAttack", amount: 19 }], equipped: null, enhancementLevel: 0,
  };
  state.inventory.equipment = [
    ...state.inventory.equipment.map<EquipmentInstance>((item) => item.id === ids.sword
      ? { ...item, modifiers: [{ kind: "flat", stat: "physicalAttack", amount: 4 }] } : item),
    { ...candidate, id: anotherId, modifiers: [{ kind: "flat", stat: "physicalAttack", amount: 8 }] }, candidate,
  ];
  state.drops = [
    { id: movementId, kind: "equipment", equipmentId: candidate.id, itemId: candidate.definitionId,
      rarity: "rare", quantity: "1", activityId: run.id, locationId: "fang-den", recordedAt: new Date().toISOString() },
    { id: cropId, kind: "stack", itemId: "wolf-pelt", quantity: "9", activityId: run.id,
      locationId: "green-fields", recordedAt: new Date().toISOString() },
  ];
  let equipped = false;
  page.on("request", (request) => {
    if (request.method() === "PUT" && request.url().includes("/equipment/")) equipped = true;
  });
  await mockApi(page, state);
  await page.goto("/expedicoes");
  const history = await openHistory(page);
  await expect(history.getByText("Pele de lobo")).toBeVisible();
  await expect(history.getByText("×9")).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await capture(page, "58-drops-recentes");
  await history.getByRole("button", { name: /Machado de ferro/ }).click();
  const item = page.getByRole("dialog", { name: "Machado de ferro" });
  await expectAdaptiveDialog(page, item);
  const comparison = item.getByRole("table", { name: "Bônus de equipamento de Guerreiro" });
  await expect(comparison.getByRole("row", { name: /Ataque físico/ })).toContainText("+4");
  await expect(comparison.getByRole("row", { name: /Ataque físico/ })).toContainText("+19");
  await expect(comparison.getByText("+8", { exact: true })).toHaveCount(0);
  await capture(page, "59-drop-comparacao");
  await item.getByRole("link", { name: "Ver equipamento de Guerreiro" }).click();
  await expect(page).toHaveURL(`/equipe/${ids.warrior}?aba=equipamento`);
  expect(equipped).toBe(false);

  state.inventory.equipment = state.inventory.equipment.filter(({ id }) => id !== actualId);
  await (await openHistory(page)).getByRole("button", { name: /Machado de ferro/ }).click();
  await expect(page.getByRole("dialog", { name: "Drop indisponível" })).toContainText("não está mais disponível na sua Bolsa");
  await expect(page.getByRole("table", { name: "Bônus de equipamento de Guerreiro" })).toHaveCount(0);
});

test("um drop confirmado aparece durante o combate sem duplicar na próxima leitura", async ({ page }) => {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 6000);
  state.activities = [run];
  state.liveScene = { phase: "searching", remainingMs: 500 };
  const drop: ActivityDrop = {
    id: cropId, kind: "stack", itemId: "wolf-pelt", quantity: "3", activityId: run.id,
    locationId: "green-fields", recordedAt: new Date().toISOString(),
  };
  await mockApi(page, state);
  let terminalServed = false;
  await page.route((url) => url.pathname === `/api/activity-drops/${run.id}/settle`, (route) => {
    if (terminalServed) state.drops = [drop];
    return route.fallback();
  });
  await page.goto(`/expedicoes/${ids.warrior}#campo-de-batalha`);
  await expect(page.getByText("Procurando inimigos")).toBeVisible();
  const history = await openHistory(page);
  await expect(history.getByText("Os itens obtidos em expedições e dungeons aparecem aqui.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(history).toBeHidden();

  const replay = sampleReplay(run.id, ids.warrior);
  state.liveScene = {
    phase: "combat",
    encounter: encounterScene.parse({ ...replay, completed: true, durationMs: 300, events: [] }),
  };
  terminalServed = true;
  await expect(page.getByRole("status").filter({ hasText: "Novo drop: Pele de lobo." })).toHaveCount(1);
  const recent = await openHistory(page);
  await expect(recent.getByText("Pele de lobo", { exact: true })).toHaveCount(1);
  await expect(recent.getByText("×3")).toBeVisible();
  await expectNoHorizontalOverflow(page);
});
