import { activity, combatPosition, encounterScene } from "@medieval-rpg/contracts";
import { expect, test } from "@playwright/test";
import { emptyResult, ids, mockApi, populatedState, runningActivity, sampleReplay, sampleResult } from "./mock-api";

for (const position of ["middle", "rear"] as const) {
  test(`Ladino de ${position}: botas alternam na aproximação, mantêm o flanco no segundo golpe e mudam de alvo`, async ({ page }) => {
    const state = populatedState();
    const run = runningActivity(ids.warrior, 3600000, sampleResult);
    const replay = sampleReplay(run.id, ids.warrior);
    const [hero, monster] = replay.combatants;
    if (!hero || !monster) throw new Error("Fixture sem dupla de combate.");
    state.activities = [run];
    state.replay = { ...replay, durationMs: 3900, combatants: [{ ...hero, classId: "rogue", position,
      equipmentAppearance: [
        { slot: "feet", definitionId: "training-boots", definitionVersion: "1" },
        { slot: "main-hand", definitionId: "steel-dagger", definitionVersion: "1" },
      ] }, { ...monster, position: "front" }, { ...monster, id: "outro", position: "middle" }],
      events: [1000, 2000, 3200].map(atMs => ({ kind: "attack", sourceId: hero.id, targetId: atMs === 3200 ? "outro" : monster.id, atMs,
        damage: 2, hit: true, blocked: false, critical: false })) };
    await mockApi(page, state);
    await page.clock.install();
    await page.goto(`/equipe/${hero.id}/combate/${run.id}`);
    await page.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
    const stage = page.locator("[data-render-state]");
    await expect(stage).toHaveAttribute("data-render-state", "running");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    await page.getByRole("button", { name: "Reproduzir" }).click();
    await page.clock.runFor(680 + 490);
    const probe = await page.evaluateHandle(() => {
      const rows: { x: number; y: number; boots: number }[] = [];
      const cache = new WeakMap<HTMLCanvasElement, number>();
      const draw = CanvasRenderingContext2D.prototype.drawImage;
      CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, image: CanvasImageSource, ...args: number[]) {
        if (this.canvas.width === 512 && image instanceof HTMLCanvasElement && image.width === 80 && image.height === 64) {
          let hash = cache.get(image);
          if (hash === undefined) {
            // Só a faixa das botas na própria textura do herói. A adaga, o
            // espelhamento do sprite e o cenário não simulam uma nova passada.
            const bytes = image.getContext("2d")!.getImageData(12, 54, 47, 10).data;
            hash = bytes.reduce((h, b) => Math.imul(h ^ b, 16777619), 2166136261);
            cache.set(image, hash);
          }
          const { e, f } = this.getTransform();
          rows.push({ x: Math.round(e), y: Math.round(f), boots: hash });
        }
        Reflect.apply(draw, this, [image, ...args]);
      } as typeof draw;
      return rows;
    });
    await page.clock.runFor(1040);
    const rows = await probe.jsonValue();
    const impact = rows.findIndex(r => r.x === 337);
    expect(impact).toBeGreaterThan(5);
    const arrival = rows.slice(0, impact).filter(r => r.x >= 301 && r.x <= 335);
    expect(new Set(arrival.map(r => r.boots)).size).toBeGreaterThanOrEqual(3);
    const hold = rows.slice(impact + 1, rows.findIndex((r, i) => i > impact && r.x > 337));
    expect(hold.length).toBeGreaterThan(2);
    expect(new Set(hold.map(r => r.boots)).size).toBe(1);
    expect(rows.at(-1)?.x).toBe(341);
    await page.clock.runFor(2100);
    const next = (await probe.jsonValue()).slice(rows.length);
    const second = next.slice(0, 60);
    expect(Math.min(...second.map(r => r.x))).toBeGreaterThanOrEqual(335);
    expect(second.some(r => r.x === 337)).toBe(true);
    // O segundo lobo fica no meio: a nova aproximação parte do flanco, não do slot.
    expect(Math.min(...next.map(r => r.x))).toBeGreaterThan(328);
    expect(next.at(-1)?.y).toBeGreaterThan(188);
    const deltas = rows.slice(1).map((r, i) => Math.hypot(r.x - rows[i]!.x, r.y - rows[i]!.y));
    expect(Math.max(...deltas)).toBeLessThan(21);
  });
}

test("Covil ao vivo: a próxima parcial não pula do slot ao contato e o desfecho libera a formação", async ({ page }) => {
  const state = populatedState();
  const warrior = state.characters.find(c => c.id === ids.warrior);
  const mage = state.characters.find(c => c.id === ids.mage);
  if (!warrior || !mage) throw new Error("Fixture sem trio.");
  const rogue = { ...warrior, id: "019ac9f0-0000-7000-8000-000000000016", classId: "rogue" as const, slot: 3 };
  const trio = [warrior, mage, rogue];
  state.characters = trio;
  state.trioLocation = true;
  const run = activity.parse({ ...runningActivity(warrior.id, 30000), locationId: "fang-den",
    party: trio.map(({ id }, i) => ({ position: combatPosition.options[i], characterId: id, result: emptyResult })) });
  state.activities = trio.map(({ id }) => ({ ...run, characterId: id }));
  const encounter = encounterScene.parse({ encounterIndex: 1, monsterId: "den-wolf", startedAtMs: 0, durationMs: 1200, events: [],
    combatants: [...trio.map(({ id, classId }, i) => ({ id, classId, position: combatPosition.options[i], side: "player",
      monsterId: null, level: 6, hp: 100, maxHp: 100, mp: 40, maxMp: 40 })), {
      id: "wolf", position: "front", classId: null, side: "enemy", monsterId: "den-wolf", level: 6, hp: 68, maxHp: 100, mp: 0, maxMp: 0,
    }] });
  state.liveScene = { phase: "combat", stage: { index: 0, total: 4 }, encounter };
  await mockApi(page, state);
  await page.clock.install();
  await page.goto(`/dungeons/${run.id}#campo-de-batalha`);
  const field = page.getByRole("figure", { name: "Campo de batalha" });
  await field.getByRole("checkbox", { name: "Modo simplificado" }).uncheck();
  await expect(field.locator("[data-render-state]")).toHaveAttribute("data-render-state", "running");
  await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 500)));
  await page.clock.runFor(2000);
  const probe = await page.evaluateHandle(() => {
    const frames: number[][] = [];
    let time = -1;
    const original = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, source: CanvasImageSource, ...coords: number[]) {
      if (this.canvas.width === 512 && source instanceof HTMLCanvasElement && source.width === 80 && source.height === 64) {
        const now = performance.now();
        if (time !== now || !frames.length || frames.at(-1)!.length === 3) frames.push([]);
        time = now;
        frames.at(-1)!.push(Math.round(this.getTransform().e));
      }
      Reflect.apply(original, this, [source, ...coords]);
    } as typeof original;
    return frames;
  });
  await page.clock.runFor(48);
  const events = [{ kind: "attack", atMs: 1220, sourceId: rogue.id, targetId: "wolf", damage: 2,
    hit: true, critical: false, blocked: false }] as const;
  state.liveScene = { ...state.liveScene, encounter: { ...encounter, durationMs: 1850, events: [...events] } };
  const nextSnapshot = () => page.waitForResponse(r => r.url().endsWith(`/activities/${run.id}/scene`));
  await Promise.all([nextSnapshot(), page.clock.runFor(640)]);
  await page.clock.runFor(720);
  state.liveScene = { ...state.liveScene, encounter: { ...encounter, durationMs: 2000, completed: true,
    events: [...events, { kind: "heal", atMs: 2000, sourceId: "wolf", targetId: "wolf", amount: 7 }] } };
  await Promise.all([nextSnapshot(), page.clock.runFor(640)]);
  await page.clock.runFor(720);
  const positions = (await probe.jsonValue()).filter(f => f.length === 3).map(f => {
    // Os dois aliados permanecem na formação. Subtrair uma ocorrência por
    // aliado também identifica o Ladino ao passar exatamente pelo x deles.
    for (const x of [225, 176]) {
      const i = f.indexOf(x);
      if (i < 0) throw new Error(`Quadro sem aliado estacionário: ${f}`);
      f.splice(i, 1);
    }
    return f[0]!;
  });
  expect(positions[0]).toBe(127);
  expect(positions).toContain(337);
  expect(positions.at(-1)).toBe(341);
  expect(Math.max(...positions.slice(1).map((x, i) => Math.abs(x - positions[i]!)))).toBeLessThan(21);
  await field.getByRole("button", { name: "PV dos combatentes" }).click();
  await expect(field.getByText("73 / 100 PV", { exact: true })).toBeVisible();
  state.liveScene = { phase: "searching", remainingMs: 1200, stage: { index: 1, total: 4 } };
  await Promise.all([nextSnapshot(), page.clock.runFor(640)]);
  await expect(field).toHaveAttribute("data-phase", "searching");
});
