import { expect, test } from "@playwright/test";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

for (const reduced of [false, true]) {
  test(`queda do lobo no replay${reduced ? " com movimento reduzido" : ""}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const replay = sampleReplay(run.id, ids.warrior);
    state.activities = [run];
    state.replay = {
      ...replay, durationMs: 1350,
      events: [
        { kind: "attack", atMs: 800, sourceId: ids.warrior, targetId: "enemy", hit: true, critical: false, blocked: false, damage: 60 },
        { kind: "knockout", atMs: 800, combatantId: "enemy" },
      ],
    };
    await mockApi(page, state);
    await page.clock.install();
    if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/equipe/${ids.warrior}/combate/${run.id}`);
    await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await page.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
        const [x = 0, , width = 0] = args;
        if (this.canvas.width === 512 && image instanceof HTMLImageElement && width > 0 && image.naturalWidth === width * 23) {
          const frame = x / width;
          if (frame >= 19) {
            const { e, f } = this.getTransform();
            const entries = new Set(this.canvas.dataset.defeats?.split(";") ?? []);
            entries.add(`${frame},${e},${f}`);
            this.canvas.dataset.defeats = [...entries].join(";");
          }
        }
        Reflect.apply(draw, this, [image, ...args]);
      } as typeof draw;
    });
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(1590);
    await page.screenshot({ path: info.outputPath("queda.png"), scale: "css" });
    await page.clock.runFor(350);
    const entries = (await stage.locator("canvas").getAttribute("data-defeats") ?? "").split(";")
      .filter(Boolean).map(item => item.split(","));
    expect([...new Set(entries.map(([frame]) => frame))]).toEqual(reduced ? ["22"] : ["19", "20", "21", "22"]);
    expect(new Set(entries.map(([, x, y]) => `${x},${y}`)).size).toBe(1);
  });
}
