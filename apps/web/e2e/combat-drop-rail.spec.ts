import { activity, combatPosition, encounterScene, type ActivityDrop } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { emptyResult, ids, mockApi, populatedState, runningActivity, sampleReplay } from "./mock-api";

for (const kind of ["expedição", "dungeon"] as const) {
  test(`drops fixos na direita durante ${kind}, apenas no desktop`, async ({ page }, info) => {
    if (info.project.name === "desktop-1280") await page.setViewportSize({ width: 1280, height: 620 });
    if (info.project.name === "desktop-1440") await page.setViewportSize({ width: 1440, height: 715 });
    const state = populatedState();
    const [warrior, mage] = state.characters;
    if (!warrior || !mage) throw new Error("Faltam os heróis da fixture.");
    const rogue = { ...warrior, id: "019ac9f0-0000-7000-8000-000000000021", classId: "rogue" as const, slot: 3 };
    const solo = runningActivity(warrior.id, 30_000);
    const run = kind === "dungeon" ? activity.parse({ ...solo, locationId: "fang-den",
      party: [warrior, mage, rogue].map(({ id }, index) => ({ position: combatPosition.options[index], characterId: id, result: emptyResult })),
    }) : solo;
    state.characters = [warrior, mage, rogue];
    state.trioLocation = true;
    state.activities = kind === "dungeon" ? state.characters.map(({ id }) => ({ ...run, characterId: id })) : [run];
    const casts = ["Bola de Fogo", "Dança das Lâminas", "Escudo Sagrado"].map((name, index) => ({
      sourceId: warrior.id, targetId: warrior.id, skillId: `test-cast-${index}`, name, atMs: 1_600 + index * 100, stage: "complete",
    }));
    const encounter = kind === "dungeon" ? encounterScene.parse({
      encounterIndex: 2, monsterId: "den-wolf", startedAtMs: 0, durationMs: 3000,
      casts,
      combatants: [
        ...state.characters.map(({ id, classId }, index) => ({ id, classId, side: "player", monsterId: null,
          position: combatPosition.options[index], level: 6, hp: 100, maxHp: 100, mp: 40, maxMp: 40 })),
        ...combatPosition.options.map(position => ({ id: `wolf-${position}`, classId: null, side: "enemy",
          position, monsterId: "den-wolf", level: 6, hp: 68, maxHp: 100, mp: 0, maxMp: 0 })),
      ],
      events: [{ kind: "attack", atMs: 900, sourceId: warrior.id, targetId: "wolf-front", hit: true, critical: false,
        blocked: false, damage: 18 }],
    }) : encounterScene.parse({ ...sampleReplay(run.id, warrior.id), durationMs: 3000, events: [], casts });
    state.liveScene = kind === "dungeon"
      ? { phase: "combat", stage: { index: 1, total: 4 }, encounter }
      : { phase: "combat", encounter };
    const base = state.inventory.equipment.find(({ id }) => id === ids.bootsSpare);
    if (!base) throw new Error("Falta o equipamento da fixture.");
    const recent: ActivityDrop[] = [
      { id: "019ade00-0000-7000-8000-000000000001", kind: "equipment", itemId: base.definitionId,
        equipmentId: base.id, rarity: base.rarity, quantity: "1", activityId: run.id, locationId: run.locationId,
        recordedAt: "2026-12-21T10:00:00.000Z" },
      ...["wolf-pelt", "ancient-tusk-fragment", "boar-tusk", "minor-health-potion", "wolf-pelt", "boar-tusk"].map((itemId, index): ActivityDrop => ({
        id: `019ade00-0000-7000-8000-${String(index + 2).padStart(12, "0")}`, kind: "stack",
        itemId, quantity: "3", activityId: run.id, locationId: run.locationId,
        recordedAt: new Date(Date.UTC(2026, 11, 21, 9, 59 - index)).toISOString(),
      })),
      { id: "019ade00-0000-7000-8000-000000000008", kind: "stack", itemId: "bear-hide", quantity: "2",
        activityId: "019ade00-0000-7000-8000-000000000010", locationId: "green-fields", recordedAt: "2026-12-21T09:53:00.000Z" },
    ];
    state.drops = recent;
    await mockApi(page, state);
    const path = kind === "dungeon" ? `/dungeons/${run.id}` : `/expedicoes/${warrior.id}`;
    await page.goto(`${path}#campo-de-batalha`);
    const rail = page.getByRole("complementary", { name: "Drops desta atividade" });
    const historyButton = page.getByRole("button", { name: "Ver drops", exact: true });
    const desktop = (page.viewportSize()?.width ?? 0) >= 1024;
    if (desktop) {
      await expect(rail.locator('img[data-item-art="wolf-pelt"]')).toBeInViewport();
      await expect(rail.getByText("Pelego de urso")).toHaveCount(0);
      await expect(rail.getByText("×3").first()).toBeVisible();
      const [bounds, viewport] = [await rail.boundingBox(), page.viewportSize()];
      if (!bounds || !viewport) throw new Error("Painel lateral sem geometria.");
      expect(bounds.x).toBeGreaterThan(viewport.width * 0.72);
      expect(bounds.y).toBeGreaterThanOrEqual(viewport.height / 2);
      const actions = await page.getByRole("button", { name: "Parar atividade" }).boundingBox();
      expect(actions?.y).toBeGreaterThan(bounds.y + bounds.height);
      const cues = page.getByRole("list", { name: "Habilidades recentes" });
      await expect(cues.getByRole("listitem")).toHaveCount(3);
      const cueBounds = await cues.boundingBox();
      if (!cueBounds) throw new Error("Histórico de ações sem geometria.");
      expect(cueBounds.y + cueBounds.height).toBeLessThan(bounds.y);
      await expect(rail.getByRole("button", { name: "Ver drops" })).toBeInViewport();
      await expect(historyButton).toHaveCount(1);
      const items = rail.getByRole("listitem");
      await expect(items).toHaveCount(5);
      await rail.getByRole("button", { name: "Próxima página" }).click();
      await expect(items).toHaveCount(2);
      await expect(rail.getByText("Pelego de urso")).toHaveCount(0);
      await expect(rail.getByRole("button", { name: "Próxima página" })).toBeDisabled();
      await rail.getByRole("button", { name: "Página anterior" }).click();
    } else {
      await expect(rail).toBeHidden();
      await expect(historyButton).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
    await expect(page.getByRole("figure", { name: "Campo de batalha" }).locator("[data-render-state]"))
      .toHaveAttribute("data-render-state", "running");
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: info.outputPath(`combate-${kind}.png`), animations: "disabled" });
    if (desktop) {
      await rail.getByRole("button", { name: /Botas de treino/ }).click();
      await expect(page.getByRole("dialog", { name: /Botas de treino/ })).toBeVisible();
      await page.keyboard.press("Escape");
    }
    await historyButton.click();
    const history = page.getByRole("dialog", { name: "Drops recentes" });
    await expect(history.getByText("Pele de lobo").first()).toBeVisible();
    await history.getByRole("combobox", { name: "Ordenar por" }).selectOption("oldest");
    const drops = history.getByRole("listitem");
    await expect(drops.first()).toContainText("Pelego de urso");
    const query = history.getByRole("searchbox", { name: "Item" });
    await query.fill("pocao");
    await history.getByRole("combobox", { name: "Tipo" }).selectOption("consumable");
    await expect(drops).toHaveCount(1);
    await expect(drops.first()).toContainText("Poção de vida menor");
    await query.fill("nenhum");
    await expect(history.getByText("Nenhum drop com esses filtros.")).toBeVisible();
    await history.getByRole("button", { name: "Limpar filtros" }).click();
    await expect(query).toHaveValue("");
    await history.getByRole("combobox", { name: "Ordenar por" }).selectOption("rarity");
    await expect(drops.first()).toContainText("Botas de treino");
    if (kind === "dungeon") {
      await history.getByRole("combobox", { name: "Origem" }).selectOption("green-fields");
      await expect(drops).toHaveCount(1);
      await expect(drops.first()).toContainText("Pelego de urso");
      await history.getByRole("combobox", { name: "Origem" }).selectOption("");
    }
    await history.getByRole("combobox", { name: "Ordenar por" }).selectOption("name");
    await expect(drops.first()).toContainText("Botas de treino");
    await page.screenshot({ path: info.outputPath(`historico-${kind}.png`), animations: "disabled" });
    await page.keyboard.press("Escape");
    if (desktop) {
      await page.setViewportSize({ width: 1100, height: 520 });
      await expect(rail.getByRole("listitem")).toHaveCount(2);
      const [shortRail, shortActions] = await Promise.all([
        rail.boundingBox(), page.getByRole("button", { name: "Parar atividade" }).boundingBox(),
      ]);
      if (!shortRail || !shortActions) throw new Error("Painel lateral sem geometria na janela baixa.");
      expect(shortRail.y + shortRail.height).toBeLessThan(shortActions.y);
      expect(shortRail.y).toBeGreaterThan(210);
      await page.screenshot({ path: info.outputPath(`janela-baixa-${kind}.png`), animations: "disabled" });
    }
    await page.goto("/inventario");
    await expect(rail).toBeHidden();
  });
}
