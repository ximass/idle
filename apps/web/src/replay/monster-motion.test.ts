import { expect, test } from "vitest";
import { monsterFrame, monsterSheets } from "./monster-motion";
import { monsterTextureAliases, monsterTextures } from "./sprites";
import { liveAftermathMs } from "./timeline";

test("as folhas cobrem todas as criaturas v2, inclusive os dois lobos", () => {
  expect(monsterSheets.map(({ id }) => id).sort()).toEqual([...Object.keys(monsterTextures), "wild-wolf"].sort());
  expect(monsterTextureAliases["den-wolf"]).toBe("wild-wolf");
  for (const { url, size } of monsterSheets) {
    expect(url).toBeTruthy();
    expect(size.frameWidth).toBeGreaterThan(40);
    expect(size.frameHeight).toBeGreaterThan(20);
  }
});

const frame = (age: number | null, hit = Infinity, down: number | null = null) =>
  monsterFrame(null, age, hit, down, undefined, Infinity);

test("o contato prevalece no ataque simultâneo e a queda encerra a sequência dentro da janela ao vivo", () => {
  expect([-420, -250, -1, 0, 82, 172, 300, 440].map((age) => frame(age))).toEqual([9,10,11,12,13,14,15,0]);
  expect(frame(0, 0)).toBe(12);
  expect([0,65,135,210].map((age) => frame(null,age))).toEqual([16,17,18,0]);
  expect([0,60,130,210,liveAftermathMs,5000].map((age) => frame(0,0,age))).toEqual([19,20,21,22,22,22]);
});

test("conjuração, interrupção e disparo espectral respeitam o cursor", () => {
  expect(monsterFrame(null,null,Infinity,null,"start",450)).toBe(10);
  expect(monsterFrame(null,null,Infinity,null,"interrupted",0)).toBe(0);
  expect(monsterFrame(null,null,Infinity,null,"complete",0)).toBe(12);
  expect(monsterFrame(null,-270,Infinity,null,undefined,Infinity,true)).toBe(12);
  expect(monsterFrame(null,-270,Infinity,null,undefined,Infinity,false)).toBe(10);
});
