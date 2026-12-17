import { expect, test } from "vitest";
import { characterLayers } from "../content/character-sprite";
import { heroFrame, heroPose, projectileLeadMs } from "./hero-motion";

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
