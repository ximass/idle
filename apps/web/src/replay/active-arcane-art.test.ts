import { expect, test } from "vitest";
import { skillPresentation } from "../content/skills";
import { arcaneActiveArt as art } from "./active-arcane-art";

test("ativas do Mago e do Ladino recebem gravuras distintas, inclusive sem cor", () => {
  const keys = ["fireball", "ice-lance", "ice-prison", "arcane-barrier", "sneak-attack", "poisoned-blade", "smoke-bomb", "weakening-toxin"];
  expect(Object.keys(art).sort()).toEqual(keys.sort());
  const silhouettes = new Set<string>();
  for (const [id, { glyph }] of Object.entries(art)) {
    expect(skillPresentation[id]).toBeDefined();
    expect(glyph).toHaveLength(5);
    for (const line of glyph) {
      expect(line.length).toBe(glyph[0].length);
      expect(line).toMatch(/^(?:[.#]{5}|[.#]{7})$/);
    }
    silhouettes.add(glyph.join("/"));
  }
  expect(silhouettes.size).toBe(keys.length);
});

test("distingue dano, aflição e intenção no catálogo", () => {
  expect(art.fireball).toMatchObject({ resolve: "hit", status: "burn" });
  expect(art["ice-prison"]).toMatchObject({ resolve: "affliction", status: "freeze" });
  expect(art["ice-lance"].resolve).toBe("hit");
  expect(art["ice-lance"]).not.toHaveProperty("status");
  expect(art["arcane-barrier"].resolve).toBe("barrier");
  expect(art["poisoned-blade"]).toMatchObject({ resolve: "affliction", status: "poison" });
  expect(art["sneak-attack"].resolve).toBe("hit");
  expect(art["smoke-bomb"].resolve).toBe("self");
  expect(art["weakening-toxin"].resolve).toBe("target");
  expect(art["weakening-toxin"]).not.toHaveProperty("status");
});
