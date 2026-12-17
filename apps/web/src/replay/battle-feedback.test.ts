import { expect, test } from "vitest";
import { impactOffset } from "./battle-feedback";

test("o impulso é limitado e só acompanha dano direto pesado ou crítico", () => {
  const hit = { kind: "attack", hit: true, blocked: false, critical: true, damage: 25, atMs: 0, sourceId: "a", targetId: "b" } as const;
  expect([-1, 0, 32, 64, 96, 128].map(age => impactOffset(hit, true, age))).toEqual([0, 2, -1, 1, -1, 0]);
  expect(impactOffset(hit, false, 0)).toBe(0);
  expect(impactOffset({ ...hit, critical: false }, true, 0)).toBe(0);
  expect(impactOffset({ ...hit, hit: false }, true, 0)).toBe(0);
  expect(impactOffset({ ...hit, absorbedDamage: 25, damage: 0 }, true, 0)).toBe(0);
  expect(impactOffset({ ...hit, critical: false, skillId: "meteor" }, true, 0)).toBe(2);
});
