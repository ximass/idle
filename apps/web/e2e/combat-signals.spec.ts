import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow } from "./helpers";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

test("efeitos no campo acompanham aplicação, cura, crítico, suprema e dissipação", async ({ page }, info) => {
  const state = populatedState();
  const run = runningActivity(ids.mage, 3600000, sampleResult);
  state.activities = [run];
  const base = sampleReplay(run.id, ids.mage);
  const [hero, enemy] = base.combatants;
  if (!hero || !enemy) throw new Error("Confronto incompleto.");
  const positions = ["front","middle","rear"] as const;
  const mage = ids.mage;
  const meteor = { sourceId: mage, targetId: "boar", skillId: "meteor", name: "Meteoro", ultimate: true } as const;
  const hit = { kind: "attack", hit: true, critical: false, blocked: false } as const;
  state.replay = {
    ...base, durationMs: 5400, monsterId: "ancient-tusk", outcome: "draw",
    combatants: [
      ...(["cleric","mage","rogue"] as const).map((classId,i) => ({
        ...hero, id: classId === "mage" ? mage : classId, classId, position: positions[i],
        equipmentAppearance: [{ slot: "main-hand" as const, definitionId: ["pilgrim-staff","runed-staff","steel-dagger"][i] ?? "", definitionVersion: "1" }],
      })),
      ...["boar","spider","wolf"].map((id,i) => ({
        ...enemy, id, hp: 150, maxHp: 150, position: positions[i],
        monsterId: ["ancient-tusk","giant-spider","den-wolf"][i] ?? "",
      })),
    ],
    casts: [
      { sourceId: "rogue", targetId: "wolf", skillId: "poisoned-blade", name: "Lâmina Envenenada", atMs: 400, stage: "complete" },
      { sourceId: mage, targetId: "boar", skillId: "fireball", name: "Bola de Fogo", atMs: 870, stage: "complete" },
      { sourceId: mage, targetId: "spider", skillId: "ice-prison", name: "Prisão Glacial", atMs: 1600, stage: "complete" },
      { sourceId: "cleric", targetId: "cleric", skillId: "heal", name: "Cura", atMs: 1980, stage: "complete" },
      { ...meteor, atMs: 2600, stage: "start" },
      { ...meteor, atMs: 3600, stage: "complete" },
    ],
    afflictions: [
      { atMs: 400, targetId: "wolf", effect: "poison", active: true },
      { atMs: 870, targetId: "boar", effect: "burn", active: true },
      { atMs: 1600, targetId: "spider", effect: "freeze", active: true },
      { atMs: 2680, targetId: "spider", effect: "freeze", active: false },
      { atMs: 2900, targetId: "wolf", effect: "poison", active: false },
      { atMs: 3000, targetId: "boar", effect: "burn", active: false },
    ],
    events: [
      { ...hit, atMs: 870, sourceId: mage, targetId: "boar", skillId: "fireball", damage: 24 },
      { ...hit, atMs: 1240, sourceId: "boar", targetId: "cleric", damage: 32 },
      { ...hit, atMs: 1400, sourceId: "rogue", targetId: "wolf", skillId: "poisoned-blade", damage: 8 },
      { kind: "heal", atMs: 1980, sourceId: "cleric", targetId: "cleric", amount: 26 },
      { ...hit, atMs: 2130, sourceId: "rogue", targetId: "wolf", critical: true, damage: 42 },
      ...["boar","spider","wolf"].map((targetId) => ({ ...hit, targetId, atMs: 3600, sourceId: mage, skillId: "meteor", damage: 36 })),
    ],
  };
  await page.clock.install();
  await mockApi(page, state);
  await page.goto(`/equipe/${mage}/combate/${run.id}`);
  const stage = page.locator("[data-render-state]");
  await expect(stage).toHaveAttribute("data-render-state", "running");
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
  const canvas = stage.locator("canvas");
  const colors = () => canvas.evaluate((el: HTMLCanvasElement) => {
    const pixels = el.getContext("2d")?.getImageData(0,0,el.width,el.height).data;
    if (!pixels) throw new Error("Campo ausente.");
    const seen = new Set<number>();
    for (let i=0; i<pixels.length; i+=4) {
      seen.add(((pixels[i] ?? 0)<<16) | ((pixels[i+1] ?? 0)<<8) | (pixels[i+2] ?? 0));
    }
    return [0x9dde39,0xffed7d,0xd6fbff,0x69ffa6,0xffdb78,0xffdf77].map((color) => seen.has(color));
  });
  await page.getByRole("button", { name: "Reproduzir" }).click();
  await page.clock.runFor(680+2200);
  expect(await colors()).toEqual([true,true,true,true,true,false]);
  await canvas.screenshot({ path: info.outputPath("efeitos.png"), scale: "css" });
  await page.getByRole("button", { name: "Pausar" }).click();
  const frame = () => canvas.evaluate((el: HTMLCanvasElement) => el.toDataURL());
  const frozen = await frame();
  await page.clock.runFor(500);
  expect(await frame()).toBe(frozen);
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.clock.runFor(930);
  expect(await colors()).toEqual([false,false,false,false,false,false]);
  await page.clock.runFor(300);
  await canvas.screenshot({ path: info.outputPath("meteoro.png"), scale: "css" });
  await page.clock.runFor(350);
  expect((await colors())[5]).toBe(true);
  await canvas.screenshot({ path: info.outputPath("suprema.png"), scale: "css" });
  await expectNoHorizontalOverflow(page);
  await page.getByRole("button", { name: "Ir ao resultado" }).click();
  await page.clock.runFor(50);
  expect(await colors()).toEqual([false,false,false,false,false,false]);
});
