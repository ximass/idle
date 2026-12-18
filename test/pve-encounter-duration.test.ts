import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  classGearContent, classGearDungeonRules, classGearExpeditionRules, classGearRules,
  expeditionActivityRules, fangDen, fangDenClassGear, fangDenGear, greenFields, greenFieldsGear, greenFieldsParty,
  mvpAlphaActivityRules, mvpAlphaContent, mvpAlphaPartyRules, mvpAlphaRules,
  mvpCombatActivityRules, mvpCombatContent, mvpCombatRules,
  mvpDungeonActivityRules, mvpDungeonContent, mvpDungeonEntryRules, mvpDungeonPacingRules, mvpDungeonRecoveryRules, mvpDungeonRules,
  mvpDungeonRunResetRules,
  mvpExpeditionActivityRules, mvpExpeditionContent, mvpExpeditionPacingRules, mvpExpeditionRules,
  mvpGearActivityRules, mvpGearContent, mvpGearDungeonActivityRules, mvpGearRules,
  soloReferenceActivityRules, soloReferenceBuilds, soloReferenceContent, soloReferenceRules,
  verticalSliceActivityRules, verticalSliceContent, verticalSliceRules,
} from "../packages/game-content/src/index.js";
import {
  advancePveActivity, advancePveParty, experienceForLevel, type PveActivityDefinition, startPveActivity, startPveParty,
  validatePveActivityDefinition,
} from "../packages/game-engine/src/index.js";
import type {
  ClassId, CombatContent, CombatPosition, LocationDefinition, PveActivityBatch, PveActivityCharacter,
  PveParty, PvePartyBatch, PvePartyCharacter,
} from "../packages/game-types/src/index.js";

const noPoints = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };
const hourMs = 3_600_000;
const potion = verticalSliceActivityRules.potion.itemId;
const reserved = [{ itemId: potion, quantity: 5n }];
const cuts = [1, 90_000, 600_001, hourMs];

type Batch = PveActivityBatch | PvePartyBatch;

function soloCharacter(definition: PveActivityDefinition): PveActivityCharacter {
  const { weaponId, actions } = soloReferenceBuilds.warrior;
  const known = new Set(definition.content.skills.map(({ id }) => id));
  const skillLoadout = definition.rules.characterSkills === true && actions.every(({ skillId }) => known.has(skillId))
    ? { skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] } }
    : definition.rules.characterSkills === true ? { skillLoadout: { actions: [], passives: [] } } : {};
  return {
    id: "018f0000-0000-7000-8000-000000000001", classId: "warrior", level: 5, experience: 0n,
    allocated: noPoints, modifiers: [], weaponId,
    resources: null, ...skillLoadout,
  };
}

function partyMember(classId: ClassId, position: CombatPosition, definition: PveActivityDefinition): PvePartyCharacter {
  const { weaponId, actions } = soloReferenceBuilds[classId];
  const level = Math.max(definition.location.minimumLevel, 6);
  return {
    id: classId, classId, position, level, weaponId, experience: experienceForLevel(level, definition.rules.experienceCurve),
    allocated: noPoints, modifiers: [], resources: null,
    skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
  };
}

function partyOf(definition: PveActivityDefinition): PveParty {
  return [partyMember("warrior", "front", definition), partyMember("mage", "middle", definition), partyMember("archer", "rear", definition)];
}

/** Execução segmentada completa, com cortes que atravessam combates; devolve tudo o que o executor produz. */
function run(definition: PveActivityDefinition, seed: string) {
  const batches: Batch[] = [];
  const isSolo = definition.location.mode === "solo";
  let checkpoint: unknown = isSolo
    ? startPveActivity({ character: soloCharacter(definition), seed, reserved }, definition)
    : startPveParty({ party: partyOf(definition), seed, reserved }, definition);
  const initial = checkpoint;
  let remaining = reserved[0]?.quantity ?? 0n;
  for (const cut of cuts) {
    const input = { untilMs: cut, closing: cut === cuts.at(-1), reserved: [{ itemId: potion, quantity: remaining }] };
    const batch = isSolo ? advancePveActivity(checkpoint, definition, input) : advancePveParty(checkpoint, definition, input);
    remaining -= batch.consumed[0]?.quantity ?? 0n;
    batches.push(batch);
    checkpoint = batch.checkpoint;
  }
  return { initial, batches };
}

/**
 * Campos de apresentação acrescentados ao lote depois do congelamento (Balanço do Covil, commit `11cd75a`). São
 * derivados do combate e não alteram resultado, checkpoint, recompensas nem PRNG; ficam fora do digest para que ele
 * continue comparando só o que o motor anterior produzia.
 */
const presentationOnlyKeys = new Set(["dungeonRuns", "dungeonHighestStage"]);

function digest(value: unknown): string {
  const text = JSON.stringify(value, (key, item: unknown) =>
    presentationOnlyKeys.has(key) ? undefined : typeof item === "bigint" ? `${item}n` : item);
  return createHash("sha256").update(text).digest("hex").slice(0, 16);
}

interface Historical { readonly name: string; readonly definition: PveActivityDefinition }

const solo = (name: string, rules: PveActivityDefinition["rules"], location: PveActivityDefinition["location"],
  combatRules: PveActivityDefinition["combatRules"], content: CombatContent): Historical =>
  ({ name, definition: { rules, location, combatRules, content } });

/** Definições de produção por versão de regras, na mesma composição dos executores da API. */
const historical: readonly Historical[] = [
  solo("green-fields/vertical-slice", verticalSliceActivityRules, greenFields, verticalSliceRules, verticalSliceContent),
  solo("green-fields/expedition", expeditionActivityRules, greenFields, verticalSliceRules, verticalSliceContent),
  solo("green-fields/mvp-expedition", mvpExpeditionActivityRules, greenFields, mvpExpeditionRules, mvpExpeditionContent),
  solo("green-fields/solo-reference", soloReferenceActivityRules, greenFields, soloReferenceRules, soloReferenceContent),
  solo("green-fields/mvp-combat", mvpCombatActivityRules, greenFields, mvpCombatRules, mvpCombatContent),
  solo("green-fields/mvp-alpha", mvpAlphaActivityRules, greenFields, mvpAlphaRules, mvpAlphaContent),
  solo("green-fields-gear/gear", mvpGearActivityRules, greenFieldsGear, mvpGearRules, mvpGearContent),
  solo("green-fields-gear/pacing", mvpExpeditionPacingRules, greenFieldsGear, mvpGearRules, mvpGearContent),
  solo("green-fields-gear/class-gear", classGearExpeditionRules, greenFieldsGear, classGearRules, classGearContent),
  solo("green-fields-party/alpha", mvpAlphaPartyRules, greenFieldsParty, mvpAlphaRules, mvpAlphaContent),
  solo("fang-den/alpha", mvpDungeonActivityRules, fangDen, mvpDungeonRules, mvpDungeonContent),
  solo("fang-den-gear/gear", mvpGearDungeonActivityRules, fangDenGear, mvpGearRules, mvpGearContent),
  solo("fang-den-gear/pacing", mvpDungeonPacingRules, fangDenGear, mvpGearRules, mvpGearContent),
  solo("fang-den-gear/recovery", mvpDungeonRecoveryRules, fangDenGear, mvpGearRules, mvpGearContent),
  solo("fang-den-gear/run-reset", mvpDungeonRunResetRules, fangDenGear, mvpGearRules, mvpGearContent),
  solo("fang-den-gear/entry", mvpDungeonEntryRules, fangDenGear, mvpGearRules, mvpGearContent),
  solo("fang-den-class-gear/class-gear", classGearDungeonRules, fangDenClassGear, classGearRules, classGearContent),
];

/**
 * Resultados congelados, gerados com o motor anterior à introdução de `LocationEncounter.maxDurationMs`
 * (digest sha256 truncado de todos os lotes de duas seeds até 1 h, com cortes que atravessam combates).
 */
const frozenDigests: Readonly<Record<string, string>> = {
  "green-fields/vertical-slice": "1ed99ca6fa74d004",
  "green-fields/expedition": "97dcd4e0d38d8506",
  "green-fields/mvp-expedition": "f91159777a455f4d",
  "green-fields/solo-reference": "37b07f3ded2a247a",
  "green-fields/mvp-combat": "d0b423f2422e42d8",
  "green-fields/mvp-alpha": "f58f92fbe2c6674a",
  "green-fields-gear/gear": "fca98649f4645cea",
  "green-fields-gear/pacing": "971d24ed03d5337d",
  "green-fields-gear/class-gear": "d8ccf460cc3e7d11",
  "green-fields-party/alpha": "beb2fc53e7b2eaac",
  "fang-den/alpha": "9f4a279b57fc9973",
  "fang-den-gear/gear": "7e436227fd588ce0",
  "fang-den-gear/pacing": "32ac9c4d3d9b093a",
  "fang-den-gear/recovery": "f103ffa5ff8943ac",
  "fang-den-gear/run-reset": "5882eab3b69e5070",
  "fang-den-gear/entry": "9bcf20fea2da89d2",
  "fang-den-class-gear/class-gear": "4989e6432cc9dc9a",
};

/** Mesma definição com a duração explícita igual ao padrão das regras em todo encontro que não a define. */
function withExplicitDuration(definition: PveActivityDefinition): PveActivityDefinition {
  const { location, rules } = definition;
  const stated = rules.encounterMaxMs;
  if (location.mode === "dungeon") {
    const stage = <T extends { readonly maxDurationMs?: number }>(value: T): T => ({ ...value, maxDurationMs: value.maxDurationMs ?? stated });
    return { ...definition, location: { ...location, stages: [stage(location.stages[0]), ...location.stages.slice(1).map(stage)], boss: stage(location.boss) } };
  }
  const encounters = location.encounters.map((encounter) => ({ ...encounter, maxDurationMs: encounter.maxDurationMs ?? stated }));
  const [first, ...rest] = encounters;
  if (first === undefined) throw new Error("Local sem encontros.");
  return { ...definition, location: { ...location, encounters: [first, ...rest] } };
}

function finished(batches: readonly Batch[]): number {
  return batches.reduce((sum, { totals }) => sum + totals.victories + totals.defeats + totals.draws, 0);
}

describe("regressão de produção sem maxDurationMs no encontro", () => {
  for (const { name, definition } of historical) {
    test(`${name}: resultado idêntico ao congelado e à duração explícita igual ao padrão`, () => {
      const seeds = ["seed-a", "seed-b"];
      const results = seeds.map((seed) => run(definition, seed));
      expect(results.every(({ batches }) => finished(batches) > 0)).toBe(true);
      expect(digest(results)).toBe(frozenDigests[name]);

      const explicit = withExplicitDuration(definition);
      expect(explicit).not.toEqual(definition);
      expect(seeds.map((seed) => run(explicit, seed))).toEqual(results);
    });
  }
});

// Duração própria por encontro (D-330)

const bossMonsterId = "wild-wolf";

/** Lobo sem ataque e com vida suficiente para que a luta passe de 60 s sem que o jogador morra. */
function resistantContent(maxHp: number): CombatContent {
  return {
    ...verticalSliceContent,
    monsters: verticalSliceContent.monsters.map((monster) => monster.id !== bossMonsterId ? monster : {
      ...monster, secondaryStats: { ...monster.secondaryStats, maxHp, physicalAttack: 0, magicAttack: 0 },
    }),
  };
}

function bossLocation(maxDurationMs?: number): LocationDefinition {
  const [wolf] = greenFields.encounters;
  return {
    id: "boss-field", mode: "solo", minimumLevel: 1,
    encounters: [maxDurationMs === undefined ? wolf : { ...wolf, maxDurationMs }],
  };
}

function bossDefinition(maxDurationMs?: number, maxHp = 1_500): PveActivityDefinition {
  return {
    rules: verticalSliceActivityRules, location: bossLocation(maxDurationMs), combatRules: verticalSliceRules,
    content: resistantContent(maxHp),
  };
}

const hero: PveActivityCharacter = {
  id: "018f0000-0000-7000-8000-000000000001", classId: "warrior", level: 1, experience: 0n,
  allocated: noPoints, modifiers: [], weaponId: "training-sword", resources: null,
};
const bossSeed = "d".repeat(64);

function firstEncounter(definition: PveActivityDefinition, untilMs = 20 * 60_000) {
  const start = startPveActivity({ character: hero, seed: bossSeed, reserved: [] }, definition);
  const batch = advancePveActivity(start, definition, { untilMs, closing: false, reserved: [] });
  return { start, batch };
}

describe("LocationEncounter.maxDurationMs", () => {
  test("com a duração maior o combate passa de 60 s e termina em vitória", () => {
    const longRun = firstEncounter(bossDefinition(600_000));
    const record = longRun.batch.lastEncounter;
    expect(record?.input.maxDurationMs).toBe(600_000);
    expect(record?.durationMs).toBeGreaterThan(verticalSliceActivityRules.encounterMaxMs);
    expect(record?.outcome).toBe("victory");

    // Sem o campo, o mesmo monstro esgota os 60 s das regras.
    const defaultRun = firstEncounter(bossDefinition(undefined));
    expect(defaultRun.batch.lastEncounter?.input.maxDurationMs).toBe(verticalSliceActivityRules.encounterMaxMs);
    expect(defaultRun.batch.lastEncounter?.durationMs).toBe(verticalSliceActivityRules.encounterMaxMs);
    expect(defaultRun.batch.lastEncounter?.outcome).toBe("draw");
  });

  test("com a duração menor o combate encerra antes, como tempo esgotado", () => {
    const { batch } = firstEncounter(bossDefinition(5_000, 1_500));
    const record = batch.lastEncounter;
    expect(record?.input.maxDurationMs).toBe(5_000);
    expect(record?.durationMs).toBe(5_000);
    expect(record?.outcome).toBe("draw");
    expect(batch.totals.victories).toBe(0);
    expect(batch.totals.draws).toBeGreaterThan(0);
    expect(batch.experience).toBe(0n);
  });

  test("encontros de trio também honram a duração do encontro", () => {
    const trio = (maxDurationMs?: number): PveActivityDefinition => {
      const [first, ...rest] = greenFieldsParty.encounters.map((encounter) =>
        maxDurationMs === undefined ? encounter : { ...encounter, maxDurationMs });
      if (first === undefined) throw new Error("Local sem encontros.");
      return {
        rules: mvpAlphaPartyRules, combatRules: mvpAlphaRules, content: mvpAlphaContent,
        location: { ...greenFieldsParty, encounters: [first, ...rest] },
      };
    };
    const first = (definition: PveActivityDefinition) => {
      const start = startPveParty({ party: partyOf(definition), seed: bossSeed, reserved: [] }, definition);
      return advancePveParty(start, definition, { untilMs: 600_000, closing: false, reserved: [] });
    };
    const shortRecord = first(trio(1_000)).lastEncounter;
    expect(shortRecord?.input.mode).toBe("pve-trio");
    expect(shortRecord?.input.maxDurationMs).toBe(1_000);
    expect(shortRecord?.durationMs).toBe(1_000);
    expect(shortRecord?.outcome).toBe("draw");
    expect(first(trio()).lastEncounter?.input.maxDurationMs).toBe(mvpAlphaPartyRules.encounterMaxMs);
  });

  test("a validação recusa duração zero, negativa, fracionária, NaN e não numérica", () => {
    const invalid = (value: unknown) => () => validatePveActivityDefinition(bossDefinition(value as number));
    for (const value of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 53, "60000"]) {
      expect(invalid(value), String(value)).toThrow(/location.encounters\[0\].maxDurationMs/);
    }
    expect(invalid(1)).not.toThrow();
    expect(invalid(undefined)).not.toThrow();
    const trioInvalid = (value: number) => () => validatePveActivityDefinition({
      rules: mvpAlphaPartyRules, combatRules: mvpAlphaRules, content: mvpAlphaContent,
      location: { ...greenFieldsParty, encounters: [{ ...greenFieldsParty.encounters[0], maxDurationMs: value }] },
    });
    expect(trioInvalid(0)).toThrow(/maxDurationMs/);
    expect(trioInvalid(Number.NaN)).toThrow(/maxDurationMs/);
    expect(trioInvalid(90_000)).not.toThrow();
  });

  test("execução contínua e segmentada, com cortes dentro do combate longo, produzem o mesmo resultado", () => {
    const definition = bossDefinition(600_000);
    const start = startPveActivity({ character: hero, seed: bossSeed, reserved: [] }, definition);
    const horizonMs = 15 * 60_000;
    const whole = advancePveActivity(start, definition, { untilMs: horizonMs, closing: true, reserved: [] });
    const duration = firstEncounter(definition).batch.lastEncounter?.durationMs ?? 0;
    expect(duration).toBeGreaterThan(61_000);
    const searchMs = definition.rules.searchMs;
    let checkpoint: unknown = start;
    let gold = 0n;
    let experience = 0n;
    const totals = { victories: 0, defeats: 0, draws: 0, interrupted: 0 };
    let sawFightingAfterDefault = false;
    for (const cut of [1, searchMs + 59_000, searchMs + 61_000, searchMs + duration - 1, searchMs + duration + 1, 5 * 60_000, horizonMs]) {
      const batch = advancePveActivity(JSON.parse(JSON.stringify(checkpoint)), definition,
        { untilMs: cut, closing: cut === horizonMs, reserved: [] });
      if (cut === searchMs + 61_000) sawFightingAfterDefault = batch.checkpoint.phase.kind === "fighting";
      checkpoint = batch.checkpoint;
      gold += batch.gold;
      experience += batch.experience;
      totals.victories += batch.totals.victories;
      totals.defeats += batch.totals.defeats;
      totals.draws += batch.totals.draws;
      totals.interrupted += batch.totals.interrupted;
    }
    expect(sawFightingAfterDefault).toBe(true);
    expect(checkpoint).toEqual(whole.checkpoint);
    expect(gold).toBe(whole.gold);
    expect(experience).toBe(whole.experience);
    expect(totals).toEqual(whole.totals);
    expect(totals.victories).toBeGreaterThan(0);
    expect(totals.draws).toBe(0);
  });

  test("não altera a definição nem o checkpoint de entrada", () => {
    const definition = bossDefinition(600_000);
    freezeDeep(definition);
    const snapshot = JSON.stringify(definition);
    const start = startPveActivity({ character: hero, seed: bossSeed, reserved: [] }, definition);
    const startSnapshot = JSON.stringify(start);
    advancePveActivity(start, definition, { untilMs: 10 * 60_000, closing: false, reserved: [] });
    expect(JSON.stringify(definition)).toBe(snapshot);
    expect(JSON.stringify(start)).toBe(startSnapshot);
  });
});

function freezeDeep(value: object): void {
  for (const child of Object.values(value)) {
    if (typeof child === "object" && child !== null && !Object.isFrozen(child)) freezeDeep(child);
  }
  Object.freeze(value);
}
