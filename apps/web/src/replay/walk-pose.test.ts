import { expect, test } from "vitest";
import { strideLength, walkFrame, walkOffset, walkPoses } from "./walk-pose";

test("cada distância produz a mesma pose, independentemente do relógio, com ciclo completo", () => {
  const samples = Array.from({ length: walkPoses + 1 }, (_, i) => i * strideLength / walkPoses);
  expect(samples.map(walkFrame)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 0]);
  expect(walkFrame(-12)).toBe(0);
});

test("os pés alternam avanço e elevação, sem deslocar a cintura nem levantar os dois ao mesmo tempo", () => {
  for (let frame = 0; frame < walkPoses; frame++) {
    const far = walkOffset(frame, 60, true);
    const near = walkOffset(frame, 60, false);
    expect(far.lift === 0 || near.lift === 0).toBe(true);
    expect(walkOffset(frame, 36, true).x).toBeCloseTo(0);
    expect(walkOffset(frame, 36, false).lift).toBe(0);
  }
  expect(walkOffset(2, 60, true).lift).toBe(5);
  expect(walkOffset(6, 60, false).lift).toBe(5);
  expect(walkOffset(0, 60, true).x).toBeLessThan(walkOffset(4, 60, true).x);
  expect(walkOffset(0, 60, false).x).toBeGreaterThan(walkOffset(4, 60, false).x);
});
