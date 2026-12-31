import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

const creatures = [
  "wild-wolf", "den-wolf", "wild-boar", "bristleback-boar", "ancient-tusk", "forest-bear",
  "giant-spider", "veiled-weaver", "bandit-lurker", "outlaw-captain", "bone-warden",
  "grieving-banshee", "wandering-wisp", "hollow-oak-guardian",
];

for (const monsterId of creatures) {
  test(`movimento no replay de ${monsterId}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const replay = sampleReplay(run.id, ids.warrior);
    const [hero, enemy] = replay.combatants;
    if (!hero || !enemy) throw new Error("Duelo sem participantes.");
    const strike = { kind: "attack", hit: true, blocked: false, critical: false } as const;
    state.activities = [run];
    state.replay = {
      ...replay, monsterId, durationMs: 2040,
      combatants: [{ ...hero, equipmentAppearance: [{ slot: "main-hand", definitionId: "iron-axe", definitionVersion: "1" }] },
        { ...enemy, monsterId }],
      events: [
        { ...strike, sourceId: hero.id, targetId: enemy.id, atMs: 380, damage: 20 },
        { ...strike, sourceId: enemy.id, targetId: hero.id, atMs: 1200, damage: 14 },
        { ...strike, sourceId: enemy.id, targetId: hero.id, atMs: 2000, damage: 9 },
        { ...strike, sourceId: hero.id, targetId: enemy.id, atMs: 2040, damage: 40 },
        { kind: "knockout", combatantId: enemy.id, atMs: 2040 },
      ],
    };
    await mockApi(page, state);
    await page.clock.install();
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    // Registrar o quadro selecionado pelo Phaser, sem contar efeitos ou heróis.
    await page.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      const frames = new Set<number>();
      let sheetFrame = "";
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
        const [x,,w] = args;
        if (this.canvas.width === 512 && image instanceof HTMLImageElement && x !== undefined && w && w * 23 === image.naturalWidth) {
          frames.add(x / w);
          sheetFrame = `${w}x${args[3]}`;
          this.canvas.dataset.frames = [...frames].join(",");
          this.canvas.dataset.monsterX = String(this.getTransform().e);
        }
        // Parado, o monstro pode estar respirando: quadro de repouso composto em canvas, do tamanho de um quadro da folha.
        if (this.canvas.width === 512 && image instanceof HTMLCanvasElement && `${image.width}x${image.height}` === sheetFrame) {
          this.canvas.dataset.resting = "true";
        }
        Reflect.apply(draw, this, [image, ...args]);
      } as typeof draw;
    });
    const canvas = stage.locator("canvas");
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(680 + 1230);
    await canvas.screenshot({ path: info.outputPath("ataque.png"), scale: "css" });
    await page.clock.runFor(810);
    const contact = Number(await canvas.getAttribute("data-monster-x"));
    await page.clock.runFor(950);
    const seen = (await canvas.getAttribute("data-frames"))?.split(",").map(Number);
    // O quadro 0 só aparece se a pausa antes do primeiro golpe cair fora da respiração (período de cada espécie).
    expect(seen?.includes(0) || await canvas.getAttribute("data-resting") === "true").toBe(true);
    expect(seen).toEqual(expect.arrayContaining([10, 11, 12, 16, 17, 18, 19, 20, 21, 22]));
    expect(Math.abs(Number(await canvas.getAttribute("data-monster-x")) - contact)).toBeLessThanOrEqual(2);
    await canvas.screenshot({ path: info.outputPath("queda.png"), scale: "css" });
    await expectNoHorizontalOverflow(page);
  });
}
