import type { ClassId, EquipmentAppearance } from "@medieval-rpg/contracts";
import { describe, expect, it } from "vitest";
import { characterLayers, characterTextures, hasBackView, spriteFrame } from "./character-sprite";
import backArt from "./hero-back-layout.json";

const wear = (...items: readonly (readonly [EquipmentAppearance[number]["slot"], string])[]): EquipmentAppearance =>
  items.map(([slot, definitionId]) => ({ slot, definitionId, definitionVersion: "1" }));
const full = wear(["main-hand", "oathkeeper-mace"], ["off-hand", "wooden-shield"], ["head", "consecrated-helm"],
  ["chest", "consecrated-mail"], ["legs", "chainmail-leggings"], ["feet", "iron-greaves"]);
const walking = { walking: true, back: true };

describe("caminhada vista de costas", () => {
  it("o que está nas mãos fica atrás do corpo; depois pernas, tronco e cabeça", () => {
    const layers = characterLayers("paladin", full, walking);
    expect(layers.map(({ texture }) => texture)).toEqual([
      "oathkeeper-mace", "wooden-shield",
      "back/paladin-lower", "gear-back/chainmail-leggings--paladin",
      "gear-back/iron-greaves-far--paladin", "gear-back/iron-greaves--paladin", "gear-back/consecrated-mail--paladin-lower",
      "back/paladin-upper", "gear-back/consecrated-mail--paladin-upper", "gear-back/consecrated-helm--paladin",
      "back/paladin-grip",
    ]);
    expect(layers.filter(({ steps }) => steps).map(({ texture }) => texture)).toEqual(layers.slice(2, 7).map(({ texture }) => texture));
    for (const { texture } of layers) expect(characterTextures[texture], texture).toBeDefined();
  });

  it("a aljava fica por cima do corpo", () => {
    const layers = characterLayers("paladin", wear(["off-hand", "leather-quiver"]), walking);
    expect(layers.at(-1)?.texture).toBe("leather-quiver");
  });

  it("a arma fica na mão da vista de costas, com a cabeça para fora", () => {
    const [weapon] = characterLayers("paladin", full, walking);
    const { hand, center } = backArt.paladin;
    expect(weapon?.mirror).toBe((hand[0] ?? 0) < center);
    expect((weapon?.x ?? 0) + 8 * (weapon?.scale ?? 1)).toBeCloseTo(spriteFrame.anchorX - center + (hand[0] ?? 0));
    expect((weapon?.y ?? 0) + 26 * (weapon?.scale ?? 1)).toBeCloseTo(3 + (hand[1] ?? 0));
  });

  it("de costas, arma e escudo sobem e descem com as mãos, um tronco só por cima das pernas", () => {
    const still = characterLayers("paladin", full, walking);
    const heights = new Set<string>();
    for (let step = 0; step < 8; step++) {
      const layers = characterLayers("paladin", full, { ...walking, step });
      const [weapon, shield] = layers;
      expect(layers.map(({ texture }) => texture)).toEqual(still.map(({ texture }) => texture));
      expect(layers.filter(({ upper }) => upper).map(({ texture }) => texture))
        .toEqual(["back/paladin-upper", "gear-back/consecrated-mail--paladin-upper", "gear-back/consecrated-helm--paladin"]);
      expect(Math.abs((weapon?.y ?? 0) - (still[0]?.y ?? 0))).toBeLessThanOrEqual(2);
      expect(weapon?.x).toBe(still[0]?.x);
      heights.add(`${weapon?.y},${shield?.y}`);
    }
    expect(heights.size).toBeGreaterThan(2);
  });

  it("só vale na caminhada", () => {
    expect(characterLayers("paladin", full, { back: true })).toEqual(characterLayers("paladin", full));
  });

  const classes = ["warrior", "paladin", "rogue", "archer", "mage", "cleric"] satisfies ClassId[];
  const starters: Record<ClassId, EquipmentAppearance> = {
    warrior: wear(["main-hand", "training-sword"], ["off-hand", "wooden-shield"]),
    paladin: wear(["main-hand", "initiate-mace"], ["off-hand", "wooden-shield"]),
    rogue: wear(["main-hand", "training-dagger"], ["off-hand", "poison-pouch"]),
    archer: wear(["main-hand", "training-bow"], ["off-hand", "leather-quiver"]),
    mage: wear(["main-hand", "apprentice-staff"], ["off-hand", "enchanted-grimoire"]),
    cleric: wear(["main-hand", "acolyte-mace"], ["off-hand", "enchanted-grimoire"]),
  };
  it.each(classes)("%s: toda camada existe e a arma muda de lado com a mão", (classId) => {
    expect(hasBackView(classId)).toBe(true);
    const { hand, center } = backArt[classId];
    const back = characterLayers(classId, starters[classId], walking);
    for (const { texture } of back) expect(characterTextures[texture], texture).toBeDefined();
    const textures: string[] = back.map(({ texture }) => texture);
    const weapon = starters[classId][0]?.definitionId ?? "";
    expect(textures).toEqual(expect.arrayContaining([weapon, `back/${classId}-lower`, `back/${classId}-upper`, `back/${classId}-grip`]));
    expect(textures.indexOf(weapon)).toBeLessThan(textures.indexOf(`back/${classId}-lower`));
    expect(back.find(({ texture }) => texture === weapon)?.mirror).toBe((hand[0] ?? 0) < center);
    // Só o Paladino leva a arma na mão direita da tela quando visto de costas.
    expect((hand[0] ?? 0) < center).toBe(classId !== "paladin");
  });
});
