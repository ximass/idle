import { expect, test } from "vitest";
import { publicTrace } from "../apps/api/src/activities/pve-runner.js";
import { afflictionsAt } from "../apps/web/src/replay/timeline.js";
import { encounterScene, rankedReplay, trainingReplay } from "../packages/contracts/src/index.js";
import { mvpSkillCatalog } from "../packages/game-content/src/index.js";

const poison = { kind: "status", sourceId: "rogue", targetId: "wolf", effect: "periodic", skillId: "poisoned-blade" } as const;
const frost = { ...poison, sourceId: "mage", skillId: "blizzard", effect: "control" } as const;
const burn = { ...poison, sourceId: "mage", skillId: "fireball" } as const;

test("a última remoção encerra o sinal, inclusive com aplicações sobrepostas e substituição no mesmo instante", () => {
  const { events, afflictions } = publicTrace([
    { ...poison, change: "applied", atMs: 100 },
    { ...poison, change: "applied", atMs: 120 },
    { ...burn, change: "applied", atMs: 130 },
    { ...frost, change: "applied", atMs: 140 },
    { ...poison, change: "expired", atMs: 150 },
    { ...frost, change: "dispelled", atMs: 160 },
    { ...burn, change: "replaced", atMs: 180 },
    { ...burn, change: "applied", atMs: 180 },
    { ...poison, change: "expired", atMs: 190 },
    { ...burn, change: "expired", atMs: 200 },
  ]);
  expect(events).toEqual([]);
  expect(afflictions).toHaveLength(8);
  const active = (time: number) => [...afflictionsAt(afflictions ?? [],time)].map(({ effect }) => effect);
  expect(active(99)).toEqual([]);
  expect(active(150)).toEqual(["poison","burn","freeze"]);
  expect(active(160)).toEqual(["poison","burn"]);
  expect(active(180)).toEqual(["poison","burn"]);
  expect(active(190)).toEqual(["burn"]);
  expect(active(200)).toEqual([]);
  expect(active(100)).toEqual(["poison"]);
  for (const schema of [encounterScene, trainingReplay, rankedReplay]) {
    expect(schema.shape.afflictions.parse(afflictions)).toEqual(afflictions);
    expect(schema.shape.afflictions.parse(undefined)).toBeUndefined();
  }
});

test("resistência, dano sagrado, dano periódico de gelo e outros controles não criam aflições falsas", () => {
  expect(publicTrace([
    { ...frost, atMs: 0, change: "resisted" },
    { ...frost, atMs: 0, change: "applied", effect: "periodic" },
    { ...frost, atMs: 0, change: "applied", skillId: "divine-hammer" },
    { ...burn, atMs: 0, change: "applied", skillId: "divine-flame" },
    { ...poison, atMs: 0, change: "applied", skillId: "trap-field" },
  ])).toEqual({ events: [] });
});

test("as 18 supremas são identificadas pelo catálogo e os replays antigos continuam válidos", () => {
  const casts = publicTrace(mvpSkillCatalog.skills.map(({ id }) => ({
    kind: "skill", actorId: "hero", targetId: "enemy", atMs: 20, skillId: id, stage: "complete",
  }))).casts ?? [];
  expect(casts.filter((cast) => cast.ultimate)).toHaveLength(18);
  expect(casts.find((cast) => cast.skillId === "meteor")?.ultimate).toBe(true);
  expect(casts.find((cast) => cast.skillId === "heal")?.ultimate).toBeUndefined();
  expect(encounterScene.shape.casts.parse(casts)).toEqual(casts);
});
