import { describe, expect, it } from "vitest";
import { findPath, insideObstacle, makePath, routeLoop } from "./path";
import { greenFieldsMap } from "./maps/green-fields";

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
