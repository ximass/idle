import { expect, test } from "vitest";
import { worldContent } from "../../../../packages/game-content/src";
import { monsterBackSheets, monsterFrame, monsterSheets } from "./monster-motion";
import { monsterTextureAliases } from "./sprites";

test("as folhas cobrem todas as criaturas v2, inclusive os dois lobos", () => {
  const ids = worldContent.monsters.map(({ id }) => id).filter((id) => monsterTextureAliases[id] === undefined);
  expect(monsterSheets.map(({ id }) => id).sort()).toEqual(ids.sort());
  expect(monsterTextureAliases["den-wolf"]).toBe("wild-wolf");
  expect(monsterBackSheets.map(({ key }) => key)).toEqual(monsterSheets.map(({ id }) => `back/${id}`));
  for (const { url, size } of [...monsterSheets, ...monsterBackSheets]) {
    expect(url).toBeTruthy();
    expect(size.frameWidth).toBeGreaterThan(40);
    expect(size.frameHeight).toBeGreaterThan(20);
  }
});

const frame = (age: number | null, hit = Infinity) =>
  monsterFrame(null, age, hit, undefined, Infinity);

test("o contato prevalece no ataque simultâneo", () => {
  expect([-420, -250, -1, 0, 82, 172, 300, 440].map((age) => frame(age))).toEqual([9,10,11,12,13,14,15,0]);
  expect(frame(0, 0)).toBe(12);
  expect([0,65,135,210].map((age) => frame(null,age))).toEqual([16,17,18,0]);
});

test("conjuração, interrupção e disparo espectral respeitam o cursor", () => {
  expect(monsterFrame(null,null,Infinity,"start",450)).toBe(10);
  expect(monsterFrame(null,null,Infinity,"interrupted",0)).toBe(0);
  expect(monsterFrame(null,null,Infinity,"complete",0)).toBe(12);
  expect(monsterFrame(null,-270,Infinity,undefined,Infinity,true)).toBe(12);
  expect(monsterFrame(null,-270,Infinity,undefined,Infinity,false)).toBe(10);
});
