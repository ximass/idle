import { activity, combatPosition } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { emptyResult, ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

for (const reduced of [false, true]) {
  test(`vitória do trio após a queda do chefe com movimento ${reduced ? "reduzido" : "normal"}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.mage, 3600000, sampleResult);
    state.activities = [{ ...run, locationId: "fang-den" }];
    const replay = sampleReplay(run.id, ids.mage);
    const [hero, enemy] = replay.combatants;
    if (!hero || !enemy) throw new Error("Confronto incompleto.");
    const positions = ["front", "middle", "rear"] as const;
    const hit = { kind: "attack", hit: true, critical: false, blocked: false } as const;
    const meteor = { sourceId: ids.mage, targetId: "boss", skillId: "meteor", name: "Meteoro", ultimate: true } as const;
    state.replay = {
      ...replay, monsterId: "ancient-tusk", durationMs: 3000, dungeonCleared: true,
      combatants: [
        ...(["warrior", "cleric", "mage"] as const).map((classId, i) => ({
          ...hero, id: classId === "mage" ? ids.mage : classId, classId, position: positions[i],
          equipmentAppearance: [{ slot: "main-hand" as const, definitionId: ["iron-axe", "pilgrim-staff", "runed-staff"][i] ?? "", definitionVersion: "1" }],
        })),
        { ...enemy, monsterId: "ancient-tusk", id: "boss", position: "front" },
      ],
      casts: [{ ...meteor, stage: "start", atMs: 1800 }, { ...meteor, stage: "complete", atMs: 3000 }],
      events: [
        { ...hit, atMs: 710, sourceId: "warrior", targetId: "boss", damage: 16 },
        { ...hit, atMs: 1360, sourceId: "boss", targetId: "warrior", critical: true, damage: 80 },
        { ...hit, atMs: 2070, sourceId: "cleric", targetId: "boss", damage: 8 },
        { ...hit, atMs: 3000, sourceId: ids.mage, skillId: "meteor", targetId: "boss", damage: 36 },
        { kind: "knockout", atMs: 3000, combatantId: "boss" },
      ],
    };
    await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
    await page.clock.install();
    await mockApi(page, state);
    await page.goto(`/equipe/${ids.mage}/combate/${run.id}`);
    const result = page.getByRole("heading", { name: "Dungeon concluída" });
    if (reduced) {
      await expect(result).toBeVisible();
      await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
    }
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const canvas = stage.locator("canvas");
    const ribbon = () => canvas.evaluate((el: HTMLCanvasElement) =>
      [...(el.getContext("2d")?.getImageData(256, 25, 1, 1).data ?? [])].slice(0, 3));
    const gold = [236, 192, 112];
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(680 + 2900);
    expect(await ribbon()).not.toEqual(gold);
    await page.clock.runFor(360);
    await canvas.screenshot({ path: info.outputPath("queda.png"), scale: "css" });
    await page.clock.runFor(500);
    expect(await ribbon()).toEqual(gold);
    await canvas.screenshot({ path: info.outputPath("vitoria.png"), scale: "css" });
    await page.clock.runFor(1000);
    await expect(result).toBeVisible();
    await page.getByRole("button", { name: "Repetir" }).click();
    await page.clock.runFor(80);
    expect(await ribbon()).not.toEqual(gold);
    await page.getByRole("button", { name: "Ir ao resultado" }).click();
    await page.clock.runFor(50);
    expect(await ribbon()).toEqual(gold);
    await expectNoHorizontalOverflow(page);
  });
}

test("o campo ao vivo preserva a comemoração e libera a próxima etapa", async ({ page }) => {
  const state = populatedState();
  const [warrior, mage] = state.characters;
  if (!warrior || !mage) throw new Error("Formação ausente.");
  const rogue = { ...warrior, id: "019ac9f0-0000-7000-8000-000000000021", classId: "rogue" as const, slot: 3 };
  state.characters = [warrior, mage, rogue];
  state.trioLocation = true;
  const run = activity.parse({ ...runningActivity(warrior.id, 30_000), locationId: "fang-den",
    party: state.characters.map(({ id }, i) => ({ position: combatPosition.options[i], characterId: id, result: emptyResult })) });
  state.activities = [run];
  const sample = sampleReplay(run.id, warrior.id);
  const [player, enemy] = sample.combatants;
  if (!player || !enemy) throw new Error("Encontro ausente.");
  state.liveScene = { phase: "combat", stage: { index: 3, total: 4 }, encounter: {
    ...sample, completed: true, dungeonCleared: true, monsterId: "ancient-tusk",
    combatants: [
      ...state.characters.map(({ id, classId }, i) => ({ ...player, id, classId, position: combatPosition.options[i] })),
      { ...enemy, position: "front", monsterId: "ancient-tusk" },
    ],
  } };
  await mockApi(page, state);
  await page.goto(`/dungeons/${run.id}#campo-de-batalha`);
  const field = page.getByRole("figure", { name: "Campo de batalha" });
  await expect(field.getByRole("heading", { name: "Dungeon concluída" })).toBeVisible();
  state.liveScene = { phase: "searching", remainingMs: 1200, stage: { index: 0, total: 4 } };
  await expect(field.getByText("Etapa 1 de 4")).toBeVisible();
  await expect(field.getByText("Dungeon concluída")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});
