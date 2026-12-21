import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

declare global {
  interface Window {
    sampleHeroes(column: number): { pixels: string[]; sheet: string };
  }
}

async function observeHeroes(page: Page) {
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
  return (index: number) => page.evaluate((n) => window.sampleHeroes(n), index);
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
    const sample = await observeHeroes(page);
    await page.getByRole("button", { name: "Reproduzir" }).click();
    let time = 0;
    const samples: string[][] = [];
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

for (const [classId, weapon, offHand, reduced] of [
  ["warrior", "iron-axe", "wooden-shield"],
  ["paladin", "iron-mace", "wooden-shield"],
  ["rogue", "steel-dagger", "poison-pouch"],
  ["rogue", "steel-dagger", "poison-pouch", true],
] as const) {
  test(`gesto de combate de ${classId} no replay${reduced ? " com movimento reduzido" : ""}`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const replay = sampleReplay(run.id, ids.warrior);
    const [hero, wolf] = replay.combatants;
    if (!hero || !wolf) throw new Error("Duelo sem participantes.");
    const dodge = classId === "rogue";
    state.characters = state.characters.map(member => member.id === hero.id ? { ...member, classId } : member);
    state.activities = [run];
    state.replay = {
      ...replay, durationMs: 1900,
      combatants: [{ ...hero, classId, equipmentAppearance: [
        { slot: "main-hand", definitionId: weapon, definitionVersion: "1" },
        { slot: "off-hand", definitionId: offHand, definitionVersion: "1" },
      ] }, wolf],
      events: [{ kind: "attack", atMs: 800, sourceId: dodge ? wolf.id : hero.id, targetId: dodge ? hero.id : wolf.id,
        hit: !dodge, critical: false, blocked: false, damage: dodge ? 0 : 12 }],
    };
    await mockApi(page, state);
    await page.clock.install();
    if (reduced) await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await page.evaluate(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
        if (this.canvas.width === 512 && image instanceof HTMLCanvasElement && image.width === 80 && image.height === 64) {
          this.canvas.dataset.heroX = String(this.getTransform().e);
        }
        Reflect.apply(draw, this, [image, ...args]);
      } as typeof draw;
    });
    const canvas = stage.locator("canvas");
    const x = async () => Number(await canvas.getAttribute("data-hero-x"));
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(680 + 192);
    const home = await x();
    expect(home).toBe(218);
    await page.clock.runFor(384);
    if (classId === "warrior") expect(await x()).toBeLessThan(home - 7);
    await page.clock.runFor(256);
    const contact = await x();
    if (reduced) expect(contact).toBe(home);
    else if (dodge) expect(contact).toBeLessThan(home - 20);
    else expect(contact - home).toBeCloseTo(classId === "warrior" ? 22 : 29, 0);
    await page.screenshot({ path: info.outputPath("contato.png"), scale: "css" });
    await page.clock.runFor(640);
    expect(await x()).toBe(dodge ? home : contact - 4);
  });
}

for (const [classId, weapon, support, skillId] of [
  ["archer", "hunter-bow", "leather-quiver", "precise-shot"],
  ["mage", "runed-staff", "enchanted-grimoire", "fireball"],
  ["cleric", "pilgrim-staff", "enchanted-grimoire", "heal"],
] as const) {
  test(`preparação e soltura de ${classId} no replay`, async ({ page }, info) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const replay = sampleReplay(run.id, ids.warrior);
    const [hero, wolf] = replay.combatants;
    if (!hero || !wolf) throw new Error("Duelo sem participantes.");
    const caster = { ...hero, classId, equipmentAppearance: [
      { slot: "main-hand" as const, definitionId: weapon, definitionVersion: "1" },
      { slot: "off-hand" as const, definitionId: support, definitionVersion: "1" },
    ] };
    const cast = { sourceId: hero.id, targetId: classId === "cleric" ? hero.id : wolf.id, skillId };
    state.characters = state.characters.map(member => member.id === hero.id ? { ...member, classId } : member)
      .filter(member => member.id === hero.id);
    state.activities = [run];
    state.replay = {
      ...replay, durationMs: 2100, combatants: [caster, wolf],
      casts: [
        ...(classId === "archer" ? [] : [{ ...cast, atMs: 180, stage: "start" as const }]),
        { ...cast, atMs: 1100, stage: "complete" },
      ],
      events: [classId === "cleric"
        ? { ...cast, kind: "heal", atMs: 1100, amount: 24 }
        : { ...cast, kind: "attack", atMs: 1100, hit: true, critical: false, blocked: false, damage: 24 }],
    };
    await mockApi(page, state);
    await page.clock.install();
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const sample = await observeHeroes(page);
    await page.getByRole("button", { name: "Reproduzir" }).click();
    let time = -680;
    const poseAt = async (ms: number) => {
      await page.clock.runFor(ms - time - 32);
      await sample(-1);
      await page.clock.runFor(32);
      time = ms;
      const { pixels } = await sample(0);
      expect(pixels).toHaveLength(1);
      return pixels[0];
    };
    const idle = await poseAt(96);
    const raised = await poseAt(520);
    const prepared = await poseAt(800);
    expect(prepared).not.toBe(idle);
    // A respiração troca a textura antes de erguer o arco; comparar com a pose
    // de preparo, não com outro quadro válido de repouso.
    if (classId === "archer") expect(raised).not.toBe(prepared);
    else expect(raised).toBe(prepared);
    await page.screenshot({ path: info.outputPath("preparo.png"), scale: "css" });
    const released = await poseAt(classId === "cleric" ? 1140 : 870);
    expect(released).not.toBe(prepared);
    expect(released).not.toBe(idle);
    await page.screenshot({ path: info.outputPath("soltura.png"), scale: "css" });
    const recovered = await poseAt(1760);
    expect(recovered).not.toBe(prepared);
    expect(recovered).not.toBe(released);
  });
}
