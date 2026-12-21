import { expect, test } from "vitest";
import { characterLayers } from "../content/character-sprite";
import { heroPose } from "./hero-motion";
import { heroRestFrame, isRestFrame, monsterAnatomy, monsterRestFrame, monsterRestOffset } from "./rest-motion";

const classes = ["paladin", "warrior", "rogue", "archer", "mage", "cleric"] as const;
const species = ["ancient-tusk", "wandering-wisp", "hollow-oak-guardian", "bone-warden", "giant-spider"] as const;

test("a respiração retorna à base aprovada, sem colisão com golpes e sem acumular quadros", () => {
  for (const id of classes) {
    const frames = Array.from({ length: 181 }, (_, i) => heroRestFrame(id, "original", i * 50));
    expect(new Set(frames)).toEqual(new Set([0, 32, 33, 34]));
    for (const i of [51, 28, 1, 0, 177]) expect(heroRestFrame(id, "original", i * 50)).toBe(frames[i]);
    expect(frames.some((frame, i) => frame !== heroRestFrame(id, "outro", i * 50))).toBe(true);
  }
  expect(Array.from({ length: 35 }, (_, i) => i).filter(isRestFrame)).toEqual([32, 33, 34]);
});

test("os seis gestos têm postura própria e as três poses apoiam a mesma bota e perna", () => {
  expect(new Set(classes.map(id => JSON.stringify(heroPose(id, 33)))).size).toBe(6);
  for (const id of classes) {
    const worn = [
      { slot: "main-hand", definitionId: "iron-mace", definitionVersion: "1" },
      { slot: "feet", definitionId: "training-boots", definitionVersion: "1" },
    ] as const;
    for (const frame of [32, 33, 34]) {
      const pose = heroPose(id, frame);
      expect(pose?.torsoAngle).toBeDefined();
      const layers = characterLayers(id, [...worn], pose);
      const foot = (n: number) => characterLayers(id, [...worn], heroPose(id, n)).filter(l => l.steps);
      expect(foot(frame)).toEqual(foot(32));
      expect(foot(frame).map(l => l.texture)).toContain(`armor/training-boots--${id}`);
      const grip = layers.find(l => l.texture === `grip/${id}`);
      expect(layers.find(l => l.texture === "iron-mace")?.rotation?.pivot).toEqual([(grip?.x ?? -99) + 2, (grip?.y ?? -99) + 2]);
      expect(characterLayers(id, [], pose).find(l => l.texture === "iron-mace")).toBeUndefined();
    }
  }
});

test("as criaturas observam por anatomia; pés e raízes não se deslocam em nenhum quadro", () => {
  expect(monsterRestFrame("desconhecido", "qualquer", 770)).toBe(0);
  expect(monsterRestFrame(null, "qualquer", 770)).toBe(0);
  expect(monsterAnatomy("den-wolf")).toEqual(monsterAnatomy("wild-wolf"));
  const motions: string[] = [];
  for (const id of species) {
    const anatomy = monsterAnatomy(id);
    if (!anatomy) throw new Error(id);
    const times = Array.from({ length: 180 }, (_, t) => t * 50);
    const frames = times.map(time => monsterRestFrame(id, "mesma criatura", time));
    expect(new Set(frames)).toEqual(new Set([0, 32, 33, 34]));
    expect(times.toReversed().map(time => monsterRestFrame(id, "mesma criatura", time))).toEqual(frames.toReversed());
    for (const frame of frames) for (const x of [0, 0.5, 1]) {
      expect(monsterRestOffset(anatomy, frame, x, 0.76)).toEqual([0, 0]);
      expect(monsterRestOffset(anatomy, frame, x, 1)).toEqual([0, 0]);
    }
    motions.push(JSON.stringify([0.12, 0.48, 0.86].map(x => monsterRestOffset(anatomy, 33, x, 0.35))));
  }
  expect(new Set(motions).size).toBe(species.length);
});
