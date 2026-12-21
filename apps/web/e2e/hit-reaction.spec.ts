import { expect, test } from "@playwright/test";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

for (const [classId, weapon, reduced] of [
  ["warrior", "iron-axe", false],
  ["rogue", "steel-dagger", false],
  ["archer", "hunter-bow", false],
  ["paladin", "iron-mace", false],
  ["warrior", "iron-axe", true],
] as const) {
  test(`reação no duelo de ${classId}${reduced ? " com movimento reduzido" : ""}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const replay = sampleReplay(run.id, ids.warrior);
    const [hero, wolf] = replay.combatants;
    if (!hero || !wolf) throw new Error("Duelo incompleto.");
    const block = classId === "paladin";
    state.characters = state.characters.filter(member => member.id === hero.id).map(member => ({ ...member, classId }));
    state.activities = [run];
    state.replay = {
      ...replay, durationMs: 1800, combatants: [{ ...hero, classId, equipmentAppearance: [
        { slot: "main-hand", definitionId: weapon, definitionVersion: "1" },
        { slot: "off-hand", definitionId: block || classId === "warrior" ? "wooden-shield"
          : classId === "archer" ? "leather-quiver" : "poison-pouch", definitionVersion: "1" },
      ] }, wolf],
      events: [{ kind: "attack", atMs: 800, sourceId: block ? wolf.id : hero.id, targetId: block ? hero.id : wolf.id,
        hit: true, critical: classId === "warrior", blocked: block, damage: block ? 0 : 18 }],
    };
    await mockApi(page, state);
    await page.clock.install();
    if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await page.evaluate((heroTarget) => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
        const hero = image instanceof HTMLCanvasElement && image.width === 80 && image.height === 64;
        const monster = image instanceof HTMLImageElement && image.naturalWidth === (args[2] ?? 0) * 23;
        if (this.canvas.width === 512 && (heroTarget ? hero : monster)) {
          this.canvas.dataset.targetX = String(this.getTransform().e);
        }
        Reflect.apply(draw, this, [image, ...args]);
      } as typeof draw;
    }, block);
    const canvas = stage.locator("canvas");
    const x = async () => Number(await canvas.getAttribute("data-target-x"));
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(680 + 240);
    const home = await x();
    expect(home).toBe(block ? 218 : 294);
    await page.clock.runFor(528);
    expect(await x()).toBe(home);
    const offsets: number[] = [];
    for (let frame = 0; frame < 9; frame++) {
      await page.clock.runFor(16);
      offsets.push((await x() - home) * (block ? -1 : 1));
      if (frame === 4) await page.screenshot({ path: info.outputPath("impacto.png"), scale: "css" });
    }
    const peak = Math.max(...offsets);
    if (reduced) expect(peak).toBe(0);
    else if (block) expect(peak).toBe(2);
    else if (classId === "rogue") expect(peak).toBe(4);
    else if (classId === "archer") expect([7, 8]).toContain(peak);
    else expect(peak).toBeGreaterThanOrEqual(11);
    await page.clock.runFor(320);
    expect(await x()).toBe(home);
  });
}
