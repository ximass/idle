import { describe, expect, it } from "vitest";
import { findPath, insideObstacle, makePath, routeLoop } from "./path";
import { eldoriaOutskirtsMap } from "./maps/eldoria-outskirts";
import { greenFieldsMap } from "./maps/green-fields";
import { mistHollowMap } from "./maps/mist-hollow";
import { whisperingThicketMap } from "./maps/whispering-thicket";

const map = { width: 600, height: 400 };
const rock = { x: 300, y: 200, rx: 60, ry: 30 };

const samples = (points: readonly { x: number; y: number }[]) => {
  const path = makePath(points);
  return Array.from({ length: Math.ceil(path.length / 3) + 1 }, (_, i) => path.at(i * 3));
};

describe("caminhos no mapa", () => {
  it("vai em linha reta sem obstáculo no meio", () => {
    expect(findPath({ x: 50, y: 60 }, { x: 500, y: 80 }, [rock], map)).toEqual([{ x: 50, y: 60 }, { x: 500, y: 80 }]);
  });

  it("contorna a elipse sem pisar nela", () => {
    const points = findPath({ x: 80, y: 200 }, { x: 520, y: 205 }, [rock], map);
    expect(points.length).toBeGreaterThan(2);
    expect(points[0]).toEqual({ x: 80, y: 200 });
    expect(points.at(-1)).toEqual({ x: 520, y: 205 });
    for (const point of samples(points)) expect(insideObstacle(point, [rock], 2)).toBeUndefined();
  });

  it("mede o percurso, prende nas pontas e dá voltas no circuito", () => {
    const open = makePath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 50 }]);
    expect(open.length).toBe(150);
    expect(open.at(-10)).toMatchObject({ x: 0, y: 0 });
    expect(open.at(999)).toMatchObject({ x: 100, y: 50, facing: 1 });
    const loop = makePath([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 0, y: 0 }], true);
    expect(loop.at(210)).toMatchObject({ x: 10, y: 0, facing: 1 });
    expect(loop.at(150)).toMatchObject({ x: 50, facing: -1 });
    expect(makePath([{ x: 3, y: 4 }]).at(20)).toMatchObject({ x: 3, y: 4 });
  });

  it("o circuito de Campos Verdes passa pelas clareiras sem atravessar obstáculos", () => {
    const loop = routeLoop(greenFieldsMap);
    for (const stop of greenFieldsMap.route) {
      expect(loop.points.some(point => point.x === stop.x && point.y === stop.y)).toBe(true);
    }
    for (let d = 0; d < loop.length; d += 4) {
      const point = loop.at(d);
      expect(insideObstacle(point, greenFieldsMap.obstacles, 0), `${Math.round(point.x)},${Math.round(point.y)}`).toBeUndefined();
    }
  });
});

describe.each([greenFieldsMap, eldoriaOutskirtsMap, whisperingThicketMap, mistHollowMap])("percurso de $id", map => {
  it("quase não anda na vertical: os atores são vistos em três quartos", () => {
    const { points, length } = routeLoop(map);
    /** Fração do circuito em trechos com |dy| maior que `slope` vezes |dx|. */
    const steeper = (slope: number) => points.slice(1).reduce((sum, b, i) => {
      const a = points[i] as { x: number; y: number };
      const dx = Math.abs(b.x - a.x), dy = Math.abs(b.y - a.y);
      return dy > slope * dx ? sum + Math.hypot(dx, dy) : sum;
    }, 0) / length;
    expect(steeper(2), "quase vertical").toBeLessThanOrEqual(0.05);
    expect(steeper(1), "mais vertical que horizontal").toBeLessThanOrEqual(0.12);
  });
});
