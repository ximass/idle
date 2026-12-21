import { expect, test } from "@playwright/test";
import { ids, mockApi, populatedState, runningActivity, sampleReplay } from "./mock-api";

test("rajadas simultâneas no Covil levantam cascalho abaixo dos combatentes e somem em movimento reduzido", async ({ page }, info) => {
  const state = populatedState();
  const run = runningActivity(ids.mage, 60_000);
  state.activities = [{ ...run, locationId: "fang-den" }];
  const base = sampleReplay(run.id, ids.mage);
  const [mage, enemy] = base.combatants;
  if (!mage || !enemy) throw new Error("Confronto incompleto");
  const impacts = [
    { sourceId: ids.mage, targetId: enemy.id, skillId: "meteor", name: "Meteoro", ultimate: true },
    { sourceId: enemy.id, targetId: ids.mage, skillId: "ancient-tusk-charge", name: "Investida" },
  ] as const;
  state.replay = { ...base, monsterId: "ancient-tusk", outcome: "draw", durationMs: 3400,
    combatants: [{ ...mage, classId: "mage" }, { ...enemy, monsterId: "ancient-tusk" }],
    casts: ([["start", 300], ["complete", 1700]] as const).flatMap(([stage, atMs]) =>
      impacts.map(cast => ({ ...cast, stage, atMs }))),
    events: impacts.map(({ sourceId, targetId, skillId }) => ({ sourceId, targetId, skillId, kind: "attack", atMs: 1700,
      hit: true, blocked: false, critical: true, damage: 9 })),
  };
  await mockApi(page, state);
  await page.clock.install();
  await page.goto(`/equipe/${ids.mage}/combate/${run.id}`);
  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 500)));
  const canvas = stage.locator("canvas");
  await canvas.evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext("2d");
    if (!ctx) throw new Error("Campo indisponível");
    const fill = ctx.fillRect;
    ctx.fillRect = (x, y, width, height) => {
      // Cor do cascalho frio do Covil, não as faíscas do ataque nem o chão pintado.
      const color = typeof ctx.fillStyle === "string" && /^rgba\(140,\s*153,\s*147,\s*([\d.]+)\)$/.exec(ctx.fillStyle);
      if (color && Number(color[1]) > 0.08 && width === 2 && height === 2) {
        el.dataset[x < 256 ? "gritLeft" : "gritRight"] = "yes";
      }
      fill.call(ctx, x, y, width, height);
    };
  });
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.clock.runFor(680 + 1500);
  for (let i = 0; i < 15 && !(await canvas.getAttribute("data-grit-left")); i++) await page.clock.runFor(48);
  await expect(canvas).toHaveAttribute("data-grit-left", "yes");
  await expect(canvas).toHaveAttribute("data-grit-right", "yes");
  await page.clock.runFor(80);
  await page.screenshot({ path: info.outputPath("covil-dois-impactos.png"), scale: "css" });
  await canvas.evaluate(el => {
    matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", event => {
      if (event.matches) el.dataset.lessMotion = "yes";
    }, { once: true });
  });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(canvas).toHaveAttribute("data-less-motion", "yes");
  await canvas.evaluate(el => { delete el.dataset.gritLeft; delete el.dataset.gritRight; });
  await page.clock.runFor(160);
  expect(await canvas.getAttribute("data-grit-left")).toBeNull();
  expect(await canvas.getAttribute("data-grit-right")).toBeNull();
});
