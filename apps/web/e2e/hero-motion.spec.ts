import { writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

declare global {
  interface Window {
    sampleHeroes(column: number): { pixels: string[]; sheet: string };
  }
}

const kits = [
  ["paladin", "front", "iron-mace", "wooden-shield"],
  ["mage", "middle", "runed-staff", "enchanted-grimoire"],
  ["rogue", "rear", "steel-dagger", "poison-pouch"],
  ["warrior", "front", "iron-axe", "wooden-shield"],
  ["cleric", "middle", "pilgrim-staff", "enchanted-grimoire"],
  ["archer", "rear", "hunter-bow", "leather-quiver"],
] as const;

for (const equipped of [true, false]) {
  test(`poses das seis classes no replay ${equipped ? "com" : "sem"} equipamento`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    state.activities = [run];
    const replay = sampleReplay(run.id, ids.warrior);
    const combatants = kits.map(([classId, position, main, off], i) => ({
      id: classId, classId, position, side: i < 3 ? "player" as const : "enemy" as const,
      monsterId: null, level: 4, hp: 100, maxHp: 100, mp: 40, maxMp: 40,
      equipmentAppearance: equipped ? [
        { slot: "main-hand" as const, definitionId: main, definitionVersion: "1" },
        { slot: "off-hand" as const, definitionId: off, definitionVersion: "1" },
        { slot: "feet" as const, definitionId: "training-boots", definitionVersion: "1" },
      ] : [],
    }));
    state.replay = {
      ...replay, durationMs: 2800, combatants,
      casts: (["start", "complete"] as const).flatMap((stage) => combatants.map(({ id }) => ({
        sourceId: id, targetId: id, skillId: "holy-bastion", stage, atMs: stage === "start" ? 300 : 850,
      }))),
      events: combatants.map(({ id }, i) => ({
        kind: "attack", sourceId: id, targetId: combatants[(i + 3) % 6]?.id ?? "", atMs: 1900,
        hit: true, damage: 10, critical: false, blocked: false,
      })),
    };
    await mockApi(page, state);
    await page.clock.install();
    await page.goto(`/equipe/${ids.warrior}/combate/${run.id}`);
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    // Observar as texturas equipáveis realmente desenhadas, antes do espelhamento.
    await page.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      const frames = new Map<number, HTMLCanvasElement>();
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
        if (this.canvas.width === 512 && image instanceof HTMLCanvasElement && image.width === 80 && image.height === 64) {
          const { a, f } = this.getTransform();
          const lane = f < 164 ? 0 : f > 192 ? 2 : 1;
          frames.set(lane * 2 + (a < 0 ? 1 : 0), image);
        }
        Reflect.apply(draw, this, [image, ...args]);
      } as typeof draw;
      const sheet = document.createElement("canvas");
      sheet.width = 7 * 160;
      sheet.height = 6 * 128;
      const context = sheet.getContext("2d");
      if (!context) throw new Error("Sem contexto de desenho.");
      context.imageSmoothingEnabled = false;
      context.fillStyle = "#495054";
      context.fillRect(0, 0, sheet.width, sheet.height);
      window.sampleHeroes = (column) => {
        const textures = column < 0 ? [] : [...frames.entries()].sort(([a], [b]) => a - b).map(([, image]) => image);
        for (const [i, image] of textures.entries()) context.drawImage(image, column * 160, i * 128, 160, 128);
        frames.clear();
        return { pixels: textures.map((image) => image.toDataURL()), sheet: column === 6 ? sheet.toDataURL() : "" };
      };
    });
    await page.getByRole("button", { name: "Reproduzir" }).click();
    let time = 0;
    const samples: string[][] = [];
    const sample = (index: number) => page.evaluate((n) => window.sampleHeroes(n), index);
    for (const [column, ms] of [180, 650, 910, 1570, 1670, 1930, 2010].entries()) {
      await page.clock.runFor(680 + ms - time - 32);
      await sample(-1);
      await page.clock.runFor(32);
      const result = await sample(column);
      expect(result.pixels).toHaveLength(6);
      samples.push(result.pixels);
      if (result.sheet) writeFileSync(info.outputPath("poses.png"), Buffer.from(result.sheet.split(",")[1] ?? "", "base64"));
      time = 680 + ms;
    }
    for (const idle of samples[0] ?? []) {
      expect(samples[1]).not.toContain(idle);
      expect(samples[2]).not.toContain(idle);
      expect(samples[6]).not.toContain(idle);
    }
  });
}
