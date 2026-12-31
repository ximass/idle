import { describe, expect, it } from "vitest";
import { clampCenter, clampZoom, defaultZoom, deviceScale, follow, minimumZoom, viewport } from "./camera";
import { remainsAlpha } from "./encounter";
import { hasFieldMap, loadFieldMap } from "./registry";

const map = { width: 1536, height: 1024 };

describe("câmera do mapa", () => {
  it("amplia por um número inteiro de pixels da tela em qualquer densidade", () => {
    expect([1, 2, 3].map(zoom => deviceScale(zoom, 1))).toEqual([1, 2, 3]);
    expect([1, 2, 3].map(zoom => deviceScale(zoom, 2.625))).toEqual([3, 5, 8]);
    expect([1, 2, 3].map(zoom => deviceScale(zoom, 1.25))).toEqual([1, 3, 4]);
    const view = viewport({ width: 390, height: 844 }, 3, 1);
    expect(view).toMatchObject({ width: 390, height: 844, cssPerWorld: 1 });
    const odd = viewport({ width: 321, height: 641 }, 1, 2);
    expect(odd.cssWidth).toBeGreaterThanOrEqual(321);
    expect(odd.cssHeight).toBeGreaterThanOrEqual(641);
  });

  it("escolhe o zoom inicial pela tela e não deixa a vista passar do mapa", () => {
    expect(defaultZoom({ width: 320, height: 640 })).toBe(1);
    expect(defaultZoom({ width: 768, height: 1024 })).toBe(2);
    expect(defaultZoom({ width: 2560, height: 1440 })).toBe(3);
    expect(defaultZoom({ width: 844, height: 390 })).toBe(1);
    expect(minimumZoom({ width: 1440, height: 900 }, 1, map)).toBe(1);
    expect(minimumZoom({ width: 1920, height: 1080 }, 1, map)).toBe(2);
    expect(clampZoom(1, 2)).toBe(2);
    expect(clampZoom(9)).toBe(3);
  });

  it("prende a vista às bordas, desconta a área do HUD e centraliza mapa menor", () => {
    const view = { width: 400, height: 300 };
    expect(clampCenter({ x: 0, y: 0 }, view, map)).toEqual({ x: 200, y: 150 });
    expect(clampCenter({ x: 9_999, y: 9_999 }, view, map)).toEqual({ x: 1336, y: 874 });
    // A área livre está abaixo do meio da vista: a câmera sobe para o herói aparecer nela.
    expect(clampCenter({ x: 700, y: 500 }, view, map, { x: 0, y: 40 })).toEqual({ x: 700, y: 460 });
    expect(clampCenter({ x: 0, y: 0 }, { width: 2000, height: 300 }, map).x).toBe(768);
  });

  it("segue com suavidade, ou salta sem ela", () => {
    const from = { x: 0, y: 0 }, to = { x: 100, y: 0 };
    expect(follow(from, to, 16, false)).toBe(to);
    const half = follow(from, to, 100, true).x;
    expect(half).toBeGreaterThan(30);
    expect(half).toBeLessThan(100);
    // Independente da taxa de quadros.
    expect(follow(follow(from, to, 50, true), to, 50, true).x).toBeCloseTo(half);
    expect(follow({ x: 99.8, y: 0 }, to, 16, true)).toBe(to);
  });

  it("os restos ficam um tempo e somem", () => {
    expect(remainsAlpha(0)).toBe(1);
    expect(remainsAlpha(1_700)).toBeGreaterThan(0);
    expect(remainsAlpha(1_700)).toBeLessThan(1);
    expect(remainsAlpha(10_000)).toBe(0);
  });

  it("só as localidades com mapa o recebem, cada mapa carregado sob demanda", async () => {
    for (const id of ["green-fields", "eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing", "fang-den"]) {
      expect(hasFieldMap(id)).toBe(true);
      expect((await loadFieldMap(id))?.id).toBe(id);
    }
    for (const id of ["green-fields-trio", null, undefined, "toString"]) {
      expect(hasFieldMap(id)).toBe(false);
      expect(await loadFieldMap(id)).toBeUndefined();
    }
  });
});
