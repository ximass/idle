import type { ClassId } from "@medieval-rpg/contracts";
import { expect, test } from "vitest";
import { walkBackUpper, walkUpper } from "./walk-body";

const classes = ["warrior", "paladin", "rogue", "archer", "mage", "cleric"] satisfies ClassId[];
const steps = [0, 1, 2, 3, 4, 5, 6, 7];

test.each(classes)("%s: o tronco desce no apoio, sobe na passagem e repete a cada pé, em pixels inteiros", (classId) => {
  const poses = steps.map((step) => walkUpper(classId, step, false));
  expect(steps.map((step) => walkUpper(classId, step, false))).toEqual(poses);
  const dips = poses.map(({ torso }) => torso[1]);
  expect((dips[0] ?? 0) - (dips[2] ?? 0)).toBe(1);
  expect(dips.slice(4)).toEqual(dips.slice(0, 4));
  for (const { torso, offHand } of poses) for (const value of [...torso, ...offHand]) expect(Number.isInteger(value)).toBe(true);
});

test.each(classes)("%s: o braço balança nos dois sentidos, a arma atrasa e gira menos, arco e cajado quase parados", (classId) => {
  const free = steps.map((step) => walkUpper(classId, step, false));
  const reach = Math.max(...free.map(({ armAngle }) => Math.abs(armAngle)));
  expect(reach).toBeGreaterThanOrEqual(5);
  expect(reach).toBeLessThanOrEqual(10);
  expect((free[0]?.armAngle ?? 0) * (free[4]?.armAngle ?? 0)).toBeLessThan(0);
  expect(Math.max(...free.map(({ weaponAngle }) => Math.abs(weaponAngle)))).toBeLessThan(reach);
  for (const step of steps) expect(Math.abs(walkUpper(classId, step, true).armAngle)).toBeLessThanOrEqual(3);
});

test("o Paladino, com a maça na mão de trás, balança ao contrário dos demais", () => {
  expect(walkUpper("paladin", 0, false).armAngle).toBeLessThan(0);
  expect(walkUpper("warrior", 0, false).armAngle).toBeGreaterThan(0);
});

test("de costas, as mãos se opõem", () => {
  expect(steps.some((step) => walkBackUpper(step).weaponHand[1] > walkBackUpper(step).otherHand[1])).toBe(true);
  expect(steps.some((step) => walkBackUpper(step).weaponHand[1] < walkBackUpper(step).otherHand[1])).toBe(true);
});
