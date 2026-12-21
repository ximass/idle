import { expect, test } from "vitest";
import { skillPresentation } from "../content/skills";
import { martialActiveArt } from "./active-martial-art";

test("as oito ativas marciais usam IDs de conteúdo reais, sem incluir passivas ou supremas", () => {
  const ids = ["challenge", "brutal-strike", "guard-break", "whirlwind",
    "precise-shot", "piercing-arrow", "double-shot", "snaring-trap"];
  expect(Object.keys(martialActiveArt).sort()).toEqual(ids.sort());
  for (const id of ids) expect(skillPresentation[id]).toBeDefined();
});

test("as silhuetas têm cinco linhas legíveis e se distinguem sem depender da cor", () => {
  const shapes = Object.values(martialActiveArt).map(({ glyph }) => {
    expect(glyph).toHaveLength(5);
    for (const row of glyph) expect(row).toMatch(/^[.#]{7}$/);
    return glyph.join("");
  });
  for (const [index, shape] of shapes.entries()) {
    for (const other of shapes.slice(index + 1)) {
      const differingPixels = [...shape].filter((pixel, i) => pixel !== other[i]).length;
      expect(differingPixels).toBeGreaterThanOrEqual(6);
    }
  }
});

test("controle não desenha contato, imobilização ou condição; só disparo duplo exibe duas flechas", () => {
  for (const id of ["challenge", "guard-break", "snaring-trap"] as const) {
    expect(martialActiveArt[id].resolve).toBe("target");
    expect(martialActiveArt[id]).not.toHaveProperty("status");
  }
  expect(Object.entries(martialActiveArt).filter(([, art]) => "shots" in art))
    .toEqual([["double-shot", martialActiveArt["double-shot"]]]);
  expect(martialActiveArt["double-shot"]).toMatchObject({ shots: 2, launch: "arrow", resolve: "hit" });
});
