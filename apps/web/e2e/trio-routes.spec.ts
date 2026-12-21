import { expect, test } from "@playwright/test";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

test("três atacantes convergem sem se sobrepor e mantêm os três postos de contato no replay", async ({ page }, info) => {
  const state = populatedState();
  const run = runningActivity(ids.warrior, 3600000, sampleResult);
  const replay = sampleReplay(run.id, ids.warrior);
  const [hero, wolf] = replay.combatants;
  if (!hero || !wolf) throw new Error("Faltam combatentes na fixture.");
  const kits = [["front", "warrior", "iron-axe"], ["middle", "cleric", "pilgrim-staff"], ["rear", "rogue", "steel-dagger"]] as const;
  const trio = kits.map(([position, classId, definitionId]) => ({
    ...hero, id: classId, classId, position,
    equipmentAppearance: [{ slot: "main-hand" as const, definitionId, definitionVersion: "1" }],
  }));
  state.activities = [run];
  state.replay = { ...replay, durationMs: 2100, combatants: [...trio, { ...wolf, position: "front" }],
    events: trio.map(({ id }) => ({ kind: "attack", sourceId: id, targetId: wolf.id, atMs: 1000,
      damage: 2, hit: true, blocked: false, critical: false })) };
  await mockApi(page, state);
  await page.clock.install();
  await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
  await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  // Capturar os três últimos atores efetivamente pintados pelo Phaser. O lado
  // dos jogadores usa texturas em canvas; o único lobo usa uma folha de PNG.
  await page.evaluate(() => {
    const draw = CanvasRenderingContext2D.prototype.drawImage;
    const last: string[] = [];
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
      if (this.canvas.width === 512 && image instanceof HTMLCanvasElement && image.width === 80 && image.height === 64) {
        const { a, e, f } = this.getTransform();
        last.push(`${Math.round(e)},${Math.round(f)},${Math.sign(a)}`);
        if (last.length > 3) last.shift();
        this.canvas.dataset.trio = last.toSorted().join(";");
      }
      Reflect.apply(draw, this, [image, ...args]);
    } as typeof draw;
  });
  const canvas = stage.locator("canvas");
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.clock.runFor(680 + 320);
  const home = await canvas.getAttribute("data-trio");
  expect(home).toBe("127,151,1;176,207,1;225,178,1");
  await page.clock.runFor(704);
  const contact = await canvas.getAttribute("data-trio");
  expect(contact).toBe("233,178,1;246,207,1;337,149,-1");
  await page.screenshot({ path: info.outputPath("convergencia-do-trio.png"), scale: "css" });
  await page.clock.runFor(650);
  expect(await canvas.getAttribute("data-trio")).toBe("229,178,1;242,207,1;341,149,-1");
});

for (const fallen of ["hero", "wolf"] as const) {
  test(`queda de ${fallen} fica no contato mesmo ao saltar o replay`, async ({ page }) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const replay = sampleReplay(run.id, ids.warrior);
    const [hero, wolf] = replay.combatants;
    if (!hero || !wolf) throw new Error("Duelo ausente.");
    const fallId = fallen === "hero" ? hero.id : wolf.id;
    const survivor = fallen === "hero" ? wolf.id : hero.id;
    state.activities = [run];
    state.replay = { ...replay, durationMs: 2000, combatants: [
      { ...hero, classId: "rogue", position: "rear", hp: 70, maxHp: 70 },
      { ...wolf, position: "front", hp: 70, maxHp: 70 },
    ], events: [
      { kind: "attack", sourceId: fallId, targetId: survivor, atMs: 960, damage: 2, hit: true, blocked: false, critical: false },
      { kind: "attack", sourceId: survivor, targetId: fallId, atMs: 1000, damage: 70, hit: true, blocked: false, critical: false },
      { kind: "knockout", combatantId: fallId, atMs: 1000 },
    ] };
    await mockApi(page, state);
    await page.clock.install();
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await page.evaluate((who) => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
        const hero = image instanceof HTMLCanvasElement && image.width === 80 && image.height === 64;
        const wolf = image instanceof HTMLImageElement && image.naturalWidth === (args[2] ?? 0) * 23;
        if (this.canvas.width === 512 && (who === "hero" ? hero : wolf)) {
          const { e, f } = this.getTransform();
          this.canvas.dataset.fallAnchor = `${Math.round(e)},${Math.round(f)}`;
        }
        Reflect.apply(draw, this, [image, ...args]);
      } as typeof draw;
    }, fallen);
    const canvas = stage.locator("canvas");
    await page.getByRole("button", { name: "Ir ao resultado" }).click();
    await page.clock.runFor(48);
    const skipped = await canvas.getAttribute("data-fall-anchor");
    expect(skipped).toMatch(/^\d+,\d+$/);
    expect(skipped).not.toBe(fallen === "hero" ? "127,151" : "287,178");
    await page.getByRole("button", { name: "Repetir" }).click();
    await page.clock.runFor(680 + 1030);
    expect(await canvas.getAttribute("data-fall-anchor")).toBe(skipped);
    await page.clock.runFor(500);
    expect(await canvas.getAttribute("data-fall-anchor")).toBe(skipped);
  });
}
