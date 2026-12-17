import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const classes = ["warrior", "archer", "mage", "rogue", "cleric", "paladin"];

describe("atlas v2 de apresentação", () => {
  it.each(classes)("%s usa quatro linhas e quatro quadros de 64 px num PNG com alfa", (classId) => {
    const png = readFileSync(new URL(`../apps/web/src/assets/characters/${classId}-v2.png`, import.meta.url));
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([256, 256]);
    expect(png[25]).toBe(6);
  });
});
