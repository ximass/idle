import { expect, test } from "vitest";
import { mvpSkillCatalog } from "../../../../packages/game-content/src/mvp-skills";
import { hasSeal } from "./seal-effects";
import { sacredActiveArt } from "./active-sacred-art";

test("cobre exatamente as ativas de Clérigo e Paladino do catálogo", () => {
  const activeIds = mvpSkillCatalog.skills
    .filter(({ kind, owner }) => kind === "active" && (owner.classId === "cleric" || owner.classId === "paladin"))
    .map(({ id }) => id);
  expect(Object.keys(sacredActiveArt).sort()).toEqual(activeIds.filter((id) => !hasSeal(id)).sort());
});

test("as oito marcas têm silhuetas legíveis e distintas, inclusive espelhadas e sem cor", () => {
  const shapes = new Set<string>();
  for (const { glyph } of Object.values(sacredActiveArt)) {
    expect(glyph).toHaveLength(5);
    for (const row of glyph) expect(row).toMatch(/^(?=[.#]*#)[.#]{5}$/);
    const shape = glyph.join("/");
    const mirror = glyph.map((row) => [...row].reverse().join("")).join("/");
    expect(shapes.has(shape) || shapes.has(mirror)).toBe(false);
    shapes.add(shape);
  }
});

test("separa cura, barreira e dissipação e não presume queimadura ou atordoamento", () => {
  expect(sacredActiveArt.heal.resolve).toBe("heal");
  expect(sacredActiveArt["holy-shield"].resolve).toBe("barrier");
  expect(sacredActiveArt.cleanse.resolve).toBe("cleanse");
  expect(sacredActiveArt.purify.resolve).toBe("cleanse");
  expect(sacredActiveArt.cleanse.launch).not.toBe(sacredActiveArt.purify.launch);
  for (const id of ["divine-flame", "divine-hammer"] as const) {
    expect(sacredActiveArt[id].resolve).toBe("hit");
    expect(sacredActiveArt[id]).not.toHaveProperty("status");
  }
});
