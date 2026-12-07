import { describe, expect, it } from "vitest";
import { battlefieldMoods, battleHeight, battleWidth, moteAt, windAt } from "./ambience";

describe("atmosfera do campo", () => {
  it("é repetível no mesmo instante e fecha o ciclo sem depender do relógio real", () => {
    expect(windAt(3_100)).toBe(windAt(51_100));
    expect(windAt(3_100)).not.toBe(windAt(4_700));
    for (let i = 0; i < 23; i++) {
      const before = moteAt(i, 3_102, i >= 15, false);
      const after = moteAt(i, 51_102, i >= 15, false);
      expect([before.x, before.y, before.tilt]).toEqual([after.x, after.y, after.tilt]);
      expect(before.alpha).toBeCloseTo(after.alpha);
    }
  });

  it("mantém a primeira camada de folhas nas bordas, longe das barras de vida", () => {
    for (const mood of Object.values(battlefieldMoods)) {
      for (const [x, y, width, height] of mood.edges) {
        expect(y).toBeGreaterThanOrEqual(224);
        expect(x + width <= 108 || x >= 410).toBe(true);
        expect(x + width).toBeLessThanOrEqual(battleWidth);
        expect(y + height).toBeLessThanOrEqual(battleHeight);
      }
    }
    for (const time of [0, 1_030, 4_708, 24_450, 47_999]) {
      for (let i = 15; i < 23; i++) {
        const { x, y, alpha } = moteAt(i, time, true, false);
        expect(x < 105 || x >= 407).toBe(true);
        expect(y).toBeGreaterThan(220);
        expect(alpha).toBeLessThanOrEqual(0.66);
      }
    }
  });
});
