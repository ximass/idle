import { expect, test } from "vitest";
import { skillArtFor, skillArtIds } from "../apps/web/src/content/skill-art.js";
import { mvpSkillCatalog } from "../packages/game-content/src/mvp-skills.js";

test("cada habilidade da classe possui uma silhueta própria, independentemente da cor", () => {
  expect([...skillArtIds].sort()).toEqual(mvpSkillCatalog.skills.map(skill => skill.id).sort());
  const silhouettes = skillArtIds.map(id => skillArtFor(id).face);
  expect(new Set(silhouettes).size).toBe(60);
  expect(silhouettes).not.toContain(skillArtFor("futura-habilidade").face);
});

test("cada gravura tem contorno, luz e geometria inteira dentro do ícone", () => {
  for (const id of [...skillArtIds, "futura-habilidade"]) {
    const art = skillArtFor(id);
    expect(art.color).toMatch(/^#[0-9a-f]{6}$/);
    for (const path of [art.outline, art.face, art.gleam]) {
      const spans = [...path.matchAll(/M(\d+) (\d+)h(\d+)v(\d+)h-\d+z/g)];
      expect(spans.map(match => match[0]).join("")).toEqual(path);
      expect(spans.length).toBeGreaterThan(0);
      for (const [, x, y, w, h] of spans) {
        expect(Number(x) + Number(w)).toBeLessThanOrEqual(24);
        expect(Number(y) + Number(h)).toBeLessThanOrEqual(24);
      }
    }
  }
});
