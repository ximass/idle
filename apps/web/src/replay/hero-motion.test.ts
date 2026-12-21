import { expect, test } from "vitest";
import { castingPoint, characterLayers } from "../content/character-sprite";
import { arrowFlight } from "./bow-motion";
import { heroFrame, heroPose, projectileLeadMs, spellCue, spellFrame } from "./hero-motion";

const classes = ["warrior", "paladin", "rogue", "archer", "mage", "cleric"] as const;

test("cada classe articula o braço mesmo sem arma e preserva o apoio das duas botas", () => {
  for (let frame = 9; frame <= 24; frame++) {
    const poses = classes.map((id) => {
      const pose = heroPose(id, frame);
      const layers = characterLayers(id, [{ slot: "feet", definitionId: "training-boots", definitionVersion: "1" }], pose);
      expect(layers.find((layer) => layer.texture === `swing/${id}-arm`)?.rotation?.degrees).toBe(pose?.armAngle);
      expect(layers.filter(({ steps }) => steps).map(({ texture }) => texture)).toEqual([
        `gait/${id}-lower`, `armor/training-boots-far--${id}`, `armor/training-boots--${id}`,
      ]);
      expect(layers.some(({ texture }) => texture.startsWith("grip/"))).toBe(false);
      return JSON.stringify(pose);
    });
    expect(new Set(poses).size).toBe(6);
  }
});

test("o tiro coincide com o lançamento e a estocada prevalece sobre o passo e a reação simultânea", () => {
  const frame = (age: number, ranged: boolean, hit = Infinity) => heroFrame(null, age, ranged, undefined, Infinity, hit);
  expect(frame(-projectileLeadMs - 1, true)).toBe(11);
  expect(frame(-projectileLeadMs, true)).toBe(12);
  expect(frame(0, true)).not.toBe(12);
  expect(heroFrame(15, 0, false, undefined, Infinity, 0)).toBe(12);
  expect([0, 60, 135, 210].map((hit) => frame(Infinity, false, hit))).toEqual([22, 23, 24, 0]);
});

test("conjuração conserva a preparação até a confirmação e encerra em caso de interrupção", () => {
  const cast = (stage: "start" | "complete" | "interrupted" | "fizzle", ms: number) =>
    heroFrame(null, Infinity, false, stage, ms, Infinity);
  expect([0, 110, 220, 3000].map((ms) => cast("start", ms))).toEqual([16, 17, 18, 18]);
  expect([0, 100, 230, 360].map((ms) => cast("complete", ms))).toEqual([19, 20, 21, 0]);
  expect(cast("interrupted", 0)).toBe(0);
  expect(cast("fizzle", 0)).toBe(0);
});

test("a investida projeta o escudo junto ao punho e conserva os pés de apoio", () => {
  const shield = [{ slot: "off-hand", definitionId: "wooden-shield", definitionVersion: "1" }] as const;
  const frame = heroFrame(25, 0, false, undefined, Infinity, 0, "shield");
  const pose = heroPose("paladin", frame);
  const layers = characterLayers("paladin", [...shield], pose);
  const guard = layers.find(layer => layer.texture === "wooden-shield");
  const resting = characterLayers("paladin", [...shield]).find(layer => layer.texture === "wooden-shield");
  expect(guard?.x).toBeGreaterThan(resting?.x ?? Infinity);
  expect(guard?.y).toBeLessThan(resting?.y ?? 0);
  expect(guard?.rotation?.pivot).toEqual([50, 35]);
  expect(layers.find(layer => layer.steps)?.texture).toBe("gait/paladin-lower");
  expect(characterLayers("paladin", [], pose).some(layer => layer.texture === "wooden-shield")).toBe(false);
});

test("a arma do Guerreiro desce com o golpe e o Ladino inclina o tronco ao esquivar", () => {
  const swing = (age: number) => heroPose("warrior", heroFrame(20, age, false, undefined, Infinity, Infinity, "heavy"));
  expect(swing(-200)?.weaponAngle).toBeLessThan(0);
  expect(swing(0)?.weaponAngle).toBeGreaterThan(45);
  expect(swing(110)).toEqual(swing(0));
  expect(swing(150)?.weaponAngle).toBeGreaterThan(swing(0)?.weaponAngle ?? Infinity);
  const frame = heroFrame(null, Infinity, false, undefined, Infinity, Infinity, "thrust", 1);
  expect(heroPose("rogue", frame)?.torsoAngle).toBeLessThan(-15);
});

test("a corda acompanha a puxada e o recuo apenas nos três arcos equipados", () => {
  for (const definitionId of ["training-bow", "hunter-bow", "oakheart-longbow"]) {
    const pulls = [9, 10, 11, 12, 13].map(frame => {
      const layers = characterLayers("archer", [{ slot: "main-hand", definitionId, definitionVersion: "1" }], heroPose("archer", frame));
      return layers.find(layer => layer.texture === definitionId)?.bowPull;
    });
    expect(pulls).toEqual([2, 7, 12, -2, 0]);
  }
  expect(characterLayers("archer", [], heroPose("archer", 11)).some(layer => layer.bowPull !== undefined)).toBe(false);
});

test("a flecha parte do arco, sobe e chega ao alvo nos dois sentidos", () => {
  const from = { x: 100, y: 140 }, to = { x: 300, y: 144 };
  expect(arrowFlight(from, to, 0)).toMatchObject(from);
  expect(arrowFlight(from, to, 1)).toMatchObject(to);
  expect(arrowFlight(from, to, 0.5).y).toBeLessThan(from.y);
  for (const progress of [0, 0.25, 0.5, 1]) {
    const a = arrowFlight(from, to, progress);
    const b = arrowFlight({ ...from, x: to.x }, { ...to, x: from.x }, progress);
    expect(a.x + b.x).toBe(400);
    expect(a.y).toBe(b.y);
    expect(Math.cos(a.angle)).toBeCloseTo(-Math.cos(b.angle));
    expect(Math.sin(a.angle)).toBeCloseTo(Math.sin(b.angle));
  }
});

test("o foco acompanha o giro da arma e volta ao punho sem equipamento", () => {
  for (const classId of ["mage", "cleric"] as const) {
    const pose = heroPose(classId, 18);
    const hand = castingPoint(classId, [], pose);
    const equipped = [{ slot: "main-hand" as const, definitionId: "pilgrim-staff", definitionVersion: "1" }];
    const tip = castingPoint(classId, equipped, pose);
    expect(tip.y).toBeLessThan(hand.y - 18);
    expect(castingPoint(classId, equipped, heroPose(classId, 19)).x).toBeGreaterThan(tip.x);
    expect(castingPoint(classId, [{ slot: "off-hand", definitionId: "enchanted-grimoire", definitionVersion: "1" }], pose)).toEqual(hand);
  }
});

test("o feitiço mantém a preparação e emite um único clarão antes do impacto", () => {
  const shot = { atMs: 1100, skillId: "fireball" };
  const cast = { ...shot, stage: "start" as const, atMs: 180 };
  const launch = shot.atMs - projectileLeadMs;
  expect(spellFrame(-410, true, Infinity)).toBe(18);
  expect(spellFrame(-410, false, Infinity)).toBe(17);
  expect(spellFrame(-projectileLeadMs, true, 0)).toBe(19);
  expect(spellFrame(-projectileLeadMs + 100, true, Infinity)).toBe(20);
  expect(spellCue(cast, shot, launch - 1)).toMatchObject({ releasing: false, age: launch - 1 - cast.atMs });
  expect(spellCue(cast, shot, launch)).toMatchObject({ releasing: true, age: 0 });
  expect(spellCue(cast, shot, launch + 230)).toBeUndefined();
  expect(spellCue({ ...shot, stage: "complete" }, shot, shot.atMs)).toBeUndefined();
  expect(spellCue({ ...cast, atMs: 1200 }, shot, 1250)).toMatchObject({ releasing: false, age: 50 });
});

test("a cura só produz o clarão na conclusão e interrupções apagam a luz", () => {
  const cast = { atMs: 800, skillId: "heal" };
  expect(spellCue({ ...cast, stage: "start" }, undefined, 880)).toMatchObject({ releasing: false });
  expect(spellCue({ ...cast, stage: "complete" }, undefined, 880)).toMatchObject({ releasing: true });
  for (const stage of ["fizzle", "interrupted"] as const) expect(spellCue({ ...cast, stage }, undefined, 880)).toBeUndefined();
});
