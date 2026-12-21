import { expect, test } from "@playwright/test";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

declare global {
  interface Window {
    restPixels(): { hero?: { full: number; feet: number; anchor: string }; wolf?: { full: number; feet: number; anchor: string } };
  }
}

for (const reduced of [false, true]) {
  test(`repouso no replay mantém os pés e separa o gesto do herói e da fera (${reduced ? "reduzido" : "animado"})`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const replay = sampleReplay(run.id, ids.warrior);
    const [hero, wolf] = replay.combatants;
    if (!hero || !wolf) throw new Error("Duelo incompleto.");
    state.activities = [run];
    state.replay = { ...replay, durationMs: 7000, events: [], combatants: [
      { ...hero, equipmentAppearance: [{ slot: "main-hand", definitionId: "iron-axe", definitionVersion: "1" },
        { slot: "feet", definitionId: "training-boots", definitionVersion: "1" }] }, wolf,
    ] };
    await mockApi(page, state);
    await page.clock.install();
    await page.emulateMedia({ reducedMotion: reduced ? "reduce" : "no-preference" });
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await page.evaluate(() => {
      const original = CanvasRenderingContext2D.prototype.drawImage;
      type Recorded = { image: HTMLImageElement | HTMLCanvasElement; left: number; top: number; width: number; height: number; anchor: string };
      const last: Partial<Record<"hero" | "wolf", Recorded>> = {};
      CanvasRenderingContext2D.prototype.drawImage = function(this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
        if (this.canvas.width === 512 && (image instanceof HTMLCanvasElement || image instanceof HTMLImageElement)) {
          const w = image instanceof HTMLCanvasElement ? image.width : image.naturalWidth;
          const h = image instanceof HTMLCanvasElement ? image.height : image.naturalHeight;
          const kind = w === 80 && h === 64 ? "hero" : (w === 120 || w === 120 * 23) && h === 65 ? "wolf" : undefined;
          if (kind) {
            const { e, f } = this.getTransform();
            last[kind] = { image, width: kind === "hero" ? 80 : 120, height: h,
              left: args.length === 8 ? (args[0] ?? 0) : 0, top: args.length === 8 ? (args[1] ?? 0) : 0, anchor: `${e},${f}` };
          }
        }
        Reflect.apply(original, this, [image, ...args]);
      } as typeof original;
      window.restPixels = () => {
        const hash = (data: Uint8ClampedArray) => data.reduce((a, b) => Math.imul(a ^ b, 16777619) >>> 0, 2166136261);
        return Object.fromEntries(Object.entries(last).map(([id, item]) => {
          const c = document.createElement("canvas");
          c.width = item.width; c.height = item.height;
          const ctx = c.getContext("2d");
          if (!ctx) throw new Error("Canvas de verificação indisponível.");
          ctx.drawImage(item.image, item.left, item.top, c.width, c.height, 0, 0, c.width, c.height);
          return [id, { full: hash(ctx.getImageData(0, 0, c.width, c.height).data),
            feet: hash(ctx.getImageData(0, c.height - 7, c.width, 7).data), anchor: item.anchor }];
        }));
      };
    });
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(900);
    const samples = [];
    for (let i = 0; i < 18; i++) {
      await page.clock.runFor(156);
      samples.push(await page.evaluate(() => window.restPixels()));
    }
    for (const key of ["hero", "wolf"] as const) {
      expect(samples.every(sample => sample[key] !== undefined)).toBe(true);
      expect(new Set(samples.map(sample => sample[key]?.anchor)).size).toBe(1);
      expect(new Set(samples.map(sample => sample[key]?.feet)).size).toBe(1);
      const count = new Set(samples.map(sample => sample[key]?.full)).size;
      if (reduced) expect(count).toBe(1);
      else expect(count).toBeGreaterThanOrEqual(3);
    }
    await page.getByRole("button", { name: "Pausar" }).click();
    const paused = await page.evaluate(() => window.restPixels());
    await page.clock.runFor(590);
    expect(await page.evaluate(() => window.restPixels())).toEqual(paused);
    await page.screenshot({ path: info.outputPath("repouso.png"), scale: "css" });
  });
}
