import { expect, test } from "vitest";
import { gust, projection, spellColor } from "./field-light";

test("o vento chega primeiro à borda próxima e amortece sem deslocamento residual", () => {
  expect(gust(100, 50)).toBe(0);
  expect(gust(100, 150)).toBeGreaterThan(0.5);
  expect(gust(412, 150)).toBe(0);
  expect(gust(100, 400)).toBeLessThan(0);
  expect(gust(412, 760)).toBe(0);
});

test("a sombra se afasta da luz, espelha os lados e desaparece à distância", () => {
  const feet = { x: 256, y: 180 };
  const left = projection(feet, { x: 100, y: 150 });
  const right = projection(feet, { x: 412, y: 150 });
  expect(left.x).toBeGreaterThan(0);
  expect(left.y).toBeGreaterThan(0);
  expect(right).toEqual({ ...left, x: -left.x });
  expect(projection(feet, { x: 256, y: 220 }).y).toBeLessThan(0);
  expect(projection(feet, { x: 0, y: 0 }).alpha).toBe(0);
  expect(projection(feet, feet)).toEqual({ x: 0, y: 0, alpha: 1 });
});

test("os elementos distinguem cura, gelo e fogo sem atribuir cor a ações desconhecidas", () => {
  expect(spellColor("meteor")).toBe(spellColor("fireball"));
  expect(new Set(["fireball", "ice-lance", "heal"].map(spellColor)).size).toBe(3);
  expect(spellColor("unknown")).toBeUndefined();
});
