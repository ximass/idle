import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

// Duelos curtos e sem dano: o componente visual precisa reagir à conjuração confirmada,
// não à perda de HP. Confere um motivo por classe no próprio canvas, inclusive o opt-in reduzido.
for (const [classId, skillId, color] of [
  ["warrior", "unbreakable-fortress", 0xd69a70],
  ["archer", "relentless-barrage", 0x9ac777],
  ["mage", "arcane-overload", 0xb69beb],
  ["rogue", "shadow-veil", 0x9287ad],
  ["cleric", "consecration", 0xead99c],
  ["paladin", "redemption", 0xaeebd2],
] as const) {
  test(`assinatura da suprema de ${classId} aparece só ao conjurar${classId === "mage" ? ", mesmo com nocaute simultâneo" : ""}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const base = sampleReplay(run.id, ids.warrior);
    const [hero, enemy] = base.combatants;
    if (!hero || !enemy) throw new Error("Fixture sem dupla");
    state.characters = state.characters.map(c => c.id === hero.id ? { ...c, classId } : c);
    const cast = { sourceId: hero.id, targetId: hero.id, skillId, ultimate: true } as const;
    const simultaneous = classId === "mage" ? [
      { kind: "attack", atMs: 600, sourceId: enemy.id, targetId: hero.id,
        hit: true, blocked: false, critical: false, damage: hero.hp },
      { kind: "knockout", atMs: 600, combatantId: hero.id },
    ] as const : [];
    state.replay = { ...base, durationMs: 1900, events: [...simultaneous], combatants: [{ ...hero, classId }, enemy],
      casts: [{ ...cast, atMs: 600, stage: "start" }, { ...cast, atMs: 600, stage: "complete" }] };
    state.activities = [run];
    await mockApi(page, state);
    await page.clock.install();
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const canvas = stage.locator("canvas");
    const footprint = () => canvas.evaluate((el: HTMLCanvasElement, rgb) => {
      const rgba = el.getContext("2d")?.getImageData(0,0,el.width,el.height).data;
      if (!rgba) throw new Error("Canvas 2D ausente");
      let count = 0;
      for (let i = 0; i < rgba.length; i += 4) {
        if (rgba[i] === (rgb >> 16) && rgba[i + 1] === ((rgb >> 8) & 255) && rgba[i + 2] === (rgb & 255)) count++;
      }
      return count;
    }, color);
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(680 + 440);
    const before = await footprint();
    await page.clock.runFor(300);
    expect(await footprint()).toBeGreaterThan(before + 3);
    await page.screenshot({ path: info.outputPath(`suprema-${classId}.png`), scale: "css" });
    await page.clock.runFor(580);
    expect(await footprint()).toBeLessThanOrEqual(before + 3);
    await expectNoHorizontalOverflow(page);
  });
}
