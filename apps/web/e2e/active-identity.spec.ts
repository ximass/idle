import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

for (const [classId, skillId, color, self, reduced] of [
  ["warrior", "brutal-strike", 0xe98b64, false, false],
  ["archer", "double-shot", 0xf1cc87, false, false],
  ["mage", "ice-prison", 0x86bfdc, false, false],
  ["rogue", "smoke-bomb", 0xaba0b4, true, true],
  ["cleric", "heal", 0x9ed4ac, true, false],
  ["paladin", "holy-shield", 0xe8ca7b, true, false],
] as const) {
  test(`ativa de ${classId} tem preparação e resolução próprias${reduced ? " com movimento reduzido" : ""}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3_600_000, sampleResult);
    const base = sampleReplay(run.id, ids.warrior);
    const [hero, enemy] = base.combatants;
    if (!hero || !enemy) throw new Error("Fixture incompleta.");
    const sourceId = hero.id;
    const targetId = self ? hero.id : enemy.id;
    const atMs = 1_000;
    const cast = { sourceId, targetId, skillId };
    const hit = { kind: "attack", sourceId, targetId, atMs, skillId, damage: 7, hit: true, blocked: false, critical: false } as const;
    state.characters = state.characters.map(c => c.id === hero.id ? { ...c, classId } : c);
    state.replay = { ...base, durationMs: 1_850, combatants: [{ ...hero, classId }, enemy],
      events: classId === "warrior" ? [hit] : classId === "archer" ? [{ ...hit, hit: false, damage: 0 }, hit]
        : classId === "cleric" ? [{ kind: "heal", atMs, sourceId, targetId, amount: 9 }] : [],
      casts: [{ ...cast, atMs: 520, stage: "start" }, { ...cast, atMs, stage: "complete" }],
      ...(classId === "mage" ? { afflictions: [{ atMs, targetId, effect: "freeze", active: true }] } : {}),
      ...(classId === "paladin" ? { barriers: [{ atMs, sourceId, targetId, skillId, change: "applied" }] } : {}),
    };
    state.activities = [run];
    await mockApi(page, state);
    await page.clock.install();
    if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const canvas = stage.locator("canvas");
    await canvas.evaluate((el: HTMLCanvasElement, color) => {
      const ctx = el.getContext("2d");
      if (!ctx) throw new Error("Canvas 2D indisponível.");
      const fill = ctx.fillRect;
      const rgb = [color >> 16, (color >> 8) & 255, color & 255].join(",");
      const hex = `#${color.toString(16).padStart(6, "0")}`;
      ctx.fillRect = function (x, y, width, height) {
        const css = typeof this.fillStyle === "string" ? this.fillStyle.replace(/\s/g, "") : "";
        if ((css.startsWith(`rgba(${rgb},`) || css === hex || css === `rgb(${rgb})`) && width <= 4 && height <= 4) {
          el.dataset.activeStamps = String(Number(el.dataset.activeStamps ?? 0) + 1);
        }
        fill.call(this, x, y, width, height);
      };
    }, color);
    const stampCount = async () => Number(await canvas.getAttribute("data-active-stamps") ?? "0");
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(680 + 390);
    expect(await stampCount()).toBe(0);
    await page.clock.runFor(270);
    expect(await stampCount()).toBeGreaterThan(5);
    await canvas.evaluate(el => { delete el.dataset.activeStamps; });
    await page.clock.runFor(450);
    expect(await stampCount()).toBeGreaterThan(5);
    if (info.project.name === "mobile-320" || info.project.name === "desktop-1440") {
      await page.screenshot({ path: info.outputPath(`ativa-${classId}.png`), scale: "css" });
    }
    await page.clock.runFor(620);
    const after = await stampCount();
    await page.clock.runFor(170);
    expect(await stampCount()).toBe(after);
    await expectNoHorizontalOverflow(page);
  });
}
