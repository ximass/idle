import { describe, expect, test } from "vitest";
import {
  continuousExpeditionRules,
  expeditionActivityRules,
  greenFields,
  mvpExpeditionActivityRules,
  mvpExpeditionContent,
  mvpExpeditionRules,
  verticalSliceActivityRules,
  verticalSliceContent,
  verticalSliceRules,
} from "../packages/game-content/src/index.js";
import {
  advancePveActivity,
  calculateCharacterStats,
  experienceForLevel,
  experienceToNextLevel,
  levelForExperience,
  type PveActivityDefinition,
  simulate,
  startPveActivity,
} from "../packages/game-engine/src/index.js";
import type {
  ClassId,
  PveActivityBatch,
  PveActivityCharacter,
  PveActivityCheckpoint,
  PveActivityStack,
} from "../packages/game-types/src/index.js";

const definition: PveActivityDefinition = {
  rules: verticalSliceActivityRules,
  location: greenFields,
  combatRules: verticalSliceRules,
  content: verticalSliceContent,
};
const twelveHours = 43_200_000;
const potion = verticalSliceActivityRules.potion.itemId;
const seed = "a".repeat(64);
const curve = verticalSliceActivityRules.experienceCurve;
const weapons: Record<"warrior" | "mage" | "cleric", string> = {
  warrior: "training-sword", mage: "apprentice-staff", cleric: "acolyte-mace",
};
const noPoints = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };

function character(classId: "warrior" | "mage" | "cleric", overrides: Partial<PveActivityCharacter> = {}): PveActivityCharacter {
  return {
    id: `018f0000-0000-7000-8000-00000000000${classId.length}`,
    classId, level: 1, experience: 0n, allocated: noPoints, modifiers: [], weaponId: weapons[classId], resources: null,
    ...overrides,
  };
}

function maxima(classId: ClassId, level = 1) {
  const classDefinition = verticalSliceContent.characters.find(({ id }) => id === classId);
  if (classDefinition === undefined) throw new Error("Classe ausente.");
  return calculateCharacterStats({ definition: classDefinition, level, allocated: noPoints }, verticalSliceRules).secondaryStats;
}

interface Aggregate {
  experience: bigint;
  gold: bigint;
  loot: Map<string, bigint>;
  grants: string[];
  consumed: bigint;
  totals: PveActivityBatch["totals"];
  endedAtMs: number | null;
}

function emptyAggregate(): Aggregate {
  return {
    experience: 0n, gold: 0n, loot: new Map(), grants: [], consumed: 0n,
    totals: { victories: 0, defeats: 0, draws: 0, interrupted: 0 }, endedAtMs: null,
  };
}

function absorb(total: Aggregate, batch: PveActivityBatch) {
  total.experience += batch.experience;
  total.gold += batch.gold;
  for (const { itemId, quantity } of batch.loot) total.loot.set(itemId, (total.loot.get(itemId) ?? 0n) + quantity);
  total.grants.push(...batch.equipmentGrants);
  total.consumed += batch.consumed.reduce((sum, { quantity }) => sum + quantity, 0n);
  total.totals = {
    victories: total.totals.victories + batch.totals.victories,
    defeats: total.totals.defeats + batch.totals.defeats,
    draws: total.totals.draws + batch.totals.draws,
    interrupted: total.totals.interrupted + batch.totals.interrupted,
  };
  total.endedAtMs ??= batch.endedAtMs;
}

/** Simula a liquidação em lotes, devolvendo ao executor apenas o saldo reservado restante. */
function runSegments(checkpoint: PveActivityCheckpoint, cuts: readonly number[], reserved: bigint, activity = definition) {
  const total = emptyAggregate();
  let current = checkpoint;
  let remaining = reserved;
  let last: PveActivityBatch | undefined;
  for (const [index, cut] of cuts.entries()) {
    const closing = index === cuts.length - 1;
    const reservation: PveActivityStack[] = remaining > 0n ? [{ itemId: potion, quantity: remaining }] : [];
    const batch = advancePveActivity(JSON.parse(JSON.stringify(current)), activity, { untilMs: cut, closing, reserved: reservation });
    absorb(total, batch);
    remaining -= batch.consumed.reduce((sum, { quantity }) => sum + quantity, 0n);
    current = batch.checkpoint;
    last = batch;
    if (batch.endedAtMs !== null) break;
  }
  if (last === undefined) throw new Error("Nenhum lote executado.");
  return { total, last, remaining };
}

function boarEncounter() {
  const encounter = greenFields.encounters.find(({ monsterId }) => monsterId === "wild-boar");
  if (encounter === undefined) throw new Error("Encontro ausente.");
  return encounter;
}

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null) {
    for (const entry of Object.values(value)) deepFreeze(entry);
    Object.freeze(value);
  }
  return value;
}

test("conserva a build da expedição após serializar o checkpoint e retomar o combate", () => {
  const activity = { ...definition, rules: mvpExpeditionActivityRules,
    content: mvpExpeditionContent, combatRules: mvpExpeditionRules };
  const skillLoadout = { actions: [{ skillId: "fireball", rank: 2, condition: { kind: "always" } }], passives: [] } as const;
  const input = { seed, reserved: [], character: character("mage", { level: 3, skillLoadout }) };
  const initial = deepFreeze(startPveActivity(input, activity));
  expect(initial.character.skillLoadout).toEqual(skillLoadout);
  expect(initial.character.skillLoadout).not.toBe(skillLoadout);
  expect(() => startPveActivity(input, definition)).toThrow(/versão incompatível/);

  const whole = runSegments(initial, [60_000], 0n, activity);
  const split = runSegments(initial, [5_000, 8_000, 15_000, 60_000], 0n, activity);
  expect(split.total).toEqual(whole.total);
  expect(split.last.checkpoint).toEqual(whole.last.checkpoint);
  const record = whole.last.lastEncounter;
  if (record === null) throw new Error("Encontro com habilidade não concluído.");
  expect(record.input.players[0].build.actions).toEqual(skillLoadout.actions);
  const result = simulate(record.input, mvpExpeditionRules, mvpExpeditionContent, { trace: true });
  expect(result).toMatchObject({ status: "completed", trace: expect.arrayContaining([
    expect.objectContaining({ kind: "skill", stage: "complete", skillId: "fireball" }),
  ]) });
});

describe("curva de experiência", () => {
  test("aplica 50·L² por nível e acumula a soma dos quadrados", () => {
    expect([1, 2, 3, 4].map((level) => experienceToNextLevel(level, curve))).toEqual([50n, 200n, 450n, 800n]);
    expect([1, 2, 3, 5, 10, 15].map((level) => experienceForLevel(level, curve)))
      .toEqual([0n, 50n, 250n, 1_500n, 14_250n, 50_750n]);
    expect([0n, 49n, 50n, 249n, 250n, 1_499n, 1_500n].map((xp) => levelForExperience(xp, curve)))
      .toEqual([1, 1, 2, 2, 3, 4, 5]);
  });

  test("resolve vários níveis de uma vez sem perder precisão", () => {
    const experience = 9_223_372_036_854_775_807n;
    const level = levelForExperience(experience, curve);
    expect(experienceForLevel(level, curve)).toBeLessThanOrEqual(experience);
    expect(experienceForLevel(level + 1, curve)).toBeGreaterThan(experience);
    expect(() => levelForExperience(-1n, curve)).toThrow(RangeError);
  });
});

describe("atividade PvE solo", () => {
  test("12 horas contínuas equivalem a cortes arbitrários com progressão e poções", () => {
    const start = startPveActivity({ character: character("mage"), seed, reserved: [{ itemId: potion, quantity: 40n }] }, definition);
    const continuous = runSegments(start, [twelveHours], 40n);
    const quarterHours = Array.from({ length: 48 }, (_, index) => (index + 1) * 900_000);
    const irregular = [1, 7_919, 104_729, 1_299_709, 9_999_991, 15_485_863, 32_452_843, twelveHours];
    for (const cuts of [quarterHours, irregular]) {
      const segmented = runSegments(start, cuts, 40n);
      expect(segmented.last.checkpoint).toEqual(continuous.last.checkpoint);
      expect(segmented.total).toEqual(continuous.total);
      expect(segmented.last.level).toBe(continuous.last.level);
    }

    const { total, last } = continuous;
    expect(total.totals.victories).toBeGreaterThan(500);
    expect(total.experience).toBe(BigInt(last.checkpoint.character.experience));
    expect(last.level).toBe(levelForExperience(total.experience, curve));
    expect(last.level).toBeGreaterThanOrEqual(8);
    expect(total.gold).toBeGreaterThan(0n);
    expect(total.loot.get("wolf-pelt")).toBeGreaterThan(0n);
    expect(total.consumed).toBeGreaterThan(0n);
    expect(total.consumed).toBeLessThanOrEqual(40n);
    expect(last.checkpoint.phase.kind).toBe("ended");
    expect(last.checkpoint.processedMs).toBe(twelveHours);
  });

  test("é determinística e não altera o checkpoint nem as reservas recebidas", () => {
    const start = deepFreeze(startPveActivity({ character: character("warrior"), seed, reserved: [] }, definition));
    const reserved = deepFreeze([{ itemId: potion, quantity: 3n }]);
    const snapshot = JSON.stringify(start);
    const first = advancePveActivity(start, definition, { untilMs: 3_600_000, closing: false, reserved });
    const second = advancePveActivity(start, definition, { untilMs: 3_600_000, closing: false, reserved });
    expect(second).toEqual(first);
    expect(JSON.stringify(start)).toBe(snapshot);
    expect(reserved).toEqual([{ itemId: potion, quantity: 3n }]);
    const otherSeed = startPveActivity({ character: character("warrior"), seed: "b".repeat(64), reserved: [] }, definition);
    expect(advancePveActivity(otherSeed, definition, { untilMs: 3_600_000, closing: false, reserved }).checkpoint)
      .not.toEqual(first.checkpoint);
  });

  test("o corte encerra o encontro aberto sem recompensa e preserva HP e MP (D-286)", () => {
    const start = startPveActivity({ character: character("cleric"), seed, reserved: [] }, definition);
    let cut = 5_001;
    let open = advancePveActivity(start, definition, { untilMs: cut, closing: false, reserved: [] });
    while (open.checkpoint.phase.kind !== "fighting" || open.resources.hp === maxima("cleric").maxHp) {
      cut += 500;
      open = advancePveActivity(start, definition, { untilMs: cut, closing: false, reserved: [] });
    }
    const closed = advancePveActivity(open.checkpoint, definition, { untilMs: cut, closing: true, reserved: [] });
    expect(closed.totals).toEqual({ victories: 0, defeats: 0, draws: 0, interrupted: 1 });
    expect(closed).toMatchObject({ experience: 0n, gold: 0n, loot: [], equipmentGrants: [], consumed: [], endedAtMs: null });
    expect(closed.resources).toEqual(open.resources);
    expect(closed.checkpoint.phase).toEqual({ kind: "ended", atMs: cut });

    const direct = advancePveActivity(start, definition, { untilMs: cut, closing: true, reserved: [] });
    expect(direct.checkpoint).toEqual(closed.checkpoint);
    expect(direct.experience + open.experience).toBe(open.experience);
  });

  test("descansa a partir de 70% do HP e regenera proporcionalmente até o corte", () => {
    const max = maxima("warrior");
    const half = { hp: Math.floor(max.maxHp / 2), mp: max.maxMp };
    const start = startPveActivity({ character: character("warrior", { resources: half }), seed, reserved: [] }, definition);
    expect(start.phase).toEqual({ kind: "ready", atMs: 0 });
    const restDuration = Math.ceil(((max.maxHp - half.hp) * 10_000 * 1_000) / (max.maxHp * 200));
    const resting = advancePveActivity(start, definition, { untilMs: 10_000, closing: false, reserved: [] });
    expect(resting.checkpoint.phase).toEqual({
      kind: "recovering", cause: "rest", startedAtMs: 0, untilMs: restDuration, from: half,
    });
    const expectedHp = half.hp + Math.floor(((max.maxHp - half.hp) * 10_000) / restDuration);
    expect(resting.resources).toEqual({ hp: expectedHp, mp: max.maxMp });
    const closed = advancePveActivity(resting.checkpoint, definition, { untilMs: 10_000, closing: true, reserved: [] });
    expect(closed.resources).toEqual(resting.resources);
    const rested = advancePveActivity(resting.checkpoint, definition, { untilMs: restDuration + 1, closing: false, reserved: [] });
    expect(rested.resources).toEqual({ hp: max.maxHp, mp: max.maxMp });
    expect(rested.checkpoint.phase).toEqual({ kind: "searching", untilMs: restDuration + verticalSliceActivityRules.searchMs });
  });

  test("usa poção reservada abaixo de 50% do HP antes de decidir o descanso", () => {
    const max = maxima("mage");
    const low = { hp: Math.floor(max.maxHp * 0.45), mp: max.maxMp };
    const start = startPveActivity({ character: character("mage", { resources: low }), seed, reserved: [] }, definition);
    const withPotion = advancePveActivity(start, definition, { untilMs: 1, closing: false, reserved: [{ itemId: potion, quantity: 1n }] });
    const healed = low.hp + Math.floor((max.maxHp * 4_000) / 10_000);
    expect(withPotion.consumed).toEqual([{ itemId: potion, quantity: 1n }]);
    expect(withPotion.resources).toEqual({ hp: healed, mp: max.maxMp });
    expect(withPotion.checkpoint.phase.kind).toBe("searching");
    const without = advancePveActivity(start, definition, { untilMs: 1, closing: false, reserved: [{ itemId: "wolf-pelt", quantity: 9n }] });
    expect(without.consumed).toEqual([]);
    expect(without.checkpoint.phase).toMatchObject({ kind: "recovering", cause: "rest" });
  });

  test("recupera após derrota e encerra depois de três falhas consecutivas", () => {
    const brutal: PveActivityDefinition = {
      ...definition,
      content: {
        ...verticalSliceContent,
        monsters: verticalSliceContent.monsters.map((monster) => monster.id !== "wild-boar" ? monster : {
          ...monster, secondaryStats: { ...monster.secondaryStats, physicalAttack: 900, maxHp: 100_000 },
        }),
      },
      location: { ...greenFields, encounters: [boarEncounter()] },
    };
    const start = startPveActivity({ character: character("cleric"), seed, reserved: [] }, brutal);
    const { total, last } = runSegments(start, [twelveHours], 0n, brutal);
    expect(total.totals).toEqual({ victories: 0, defeats: 3, draws: 0, interrupted: 0 });
    expect(total.experience).toBe(0n);
    expect(last.endedAtMs).not.toBeNull();
    expect(last.checkpoint).toMatchObject({ processedMs: last.endedAtMs, phase: { kind: "ended", atMs: last.endedAtMs } });
    expect(last.resources.hp).toBe(0);
    // Duas recuperações de 120 s e três buscas de 5 s precedem a terceira derrota.
    expect(last.endedAtMs).toBeGreaterThan(2 * 120_000 + 3 * 5_000);

    const segmented = runSegments(start, [60_000, 130_000, 200_000, twelveHours], 0n, brutal);
    expect(segmented.last.checkpoint).toEqual(last.checkpoint);
    expect(segmented.total).toEqual(total);
  });

  test("aplica o novo nível somente aos encontros posteriores", () => {
    const start = startPveActivity({ character: character("warrior", { experience: 45n }), seed, reserved: [] }, definition);
    let cut = 1_000;
    let batch = advancePveActivity(start, definition, { untilMs: cut, closing: false, reserved: [] });
    while (batch.totals.victories === 0) {
      cut += 1_000;
      batch = advancePveActivity(start, definition, { untilMs: cut, closing: false, reserved: [] });
    }
    expect(batch.level).toBe(2);
    expect(batch.checkpoint.character.level).toBe(2);
    expect(batch.resources.hp).toBeLessThanOrEqual(maxima("warrior", 2).maxHp);
    expect(batch.resources.hp).toBeLessThan(maxima("warrior", 2).maxHp);

    const veteran = startPveActivity({ character: character("warrior", { experience: 1_000n }), seed, reserved: [] }, definition);
    expect(veteran.character.level).toBe(4);
  });

  test("aplica modificadores de equipamento aos atributos do combate", () => {
    const boots = [{ kind: "flat", stat: "maxHp", amount: 20 }, { kind: "flat", stat: "physicalDefense", amount: 4 }] as const;
    const equipped = startPveActivity({ character: character("warrior", { modifiers: boots }), seed, reserved: [] }, definition);
    const batch = advancePveActivity(equipped, definition, { untilMs: 1, closing: false, reserved: [] });
    expect(batch.resources.hp).toBe(maxima("warrior").maxHp + 20);
  });

  test("rejeita nível insuficiente, versões incompatíveis e cortes inválidos", () => {
    const locked = { ...definition, location: { ...greenFields, minimumLevel: 5 } };
    expect(() => startPveActivity({ character: character("mage"), seed, reserved: [] }, locked)).toThrow(RangeError);
    const start = startPveActivity({ character: character("mage"), seed, reserved: [] }, definition);
    const later = advancePveActivity(start, definition, { untilMs: 10_000, closing: false, reserved: [] });
    expect(() => advancePveActivity(later.checkpoint, definition, { untilMs: 9_999, closing: false, reserved: [] })).toThrow(RangeError);
    expect(() => advancePveActivity(later.checkpoint, definition, { untilMs: 10_000, closing: false, reserved: [] })).toThrow(RangeError);
    const newer = { ...definition, rules: { ...verticalSliceActivityRules, version: "pve-activity-9" } };
    expect(() => advancePveActivity(later.checkpoint, newer, { untilMs: 20_000, closing: false, reserved: [] }))
      .toThrow(/versão incompatível/);
    expect(() => advancePveActivity({ ...later.checkpoint, random: { algorithm: "x", words: [0, 0, 0, 0] } }, definition,
      { untilMs: 20_000, closing: false, reserved: [] })).toThrow(RangeError);
    expect(() => advancePveActivity({ ...later.checkpoint, character: { ...later.checkpoint.character, classId: "bard" } },
      definition, { untilMs: 20_000, closing: false, reserved: [] })).toThrow(RangeError);
  });
});

describe("expedição contínua", () => {
  test("consome a reserva no combate e liquida cada poção uma vez ao retomar ou fechar", () => {
    const activity: PveActivityDefinition = {
      ...definition,
      rules: { ...continuousExpeditionRules, potion: { ...continuousExpeditionRules.potion, duringCombat: true } },
    };
    const reserved = [{ itemId: potion, quantity: 2n }];
    const fighter = character("warrior", {
      resources: { hp: Math.floor(maxima("warrior").maxHp / 2), mp: 0 },
      skillLoadout: { actions: [], passives: [] },
    });
    const initial = startPveActivity({ character: fighter, seed, reserved, potionThresholdBps: 6_000 }, activity);
    const search = activity.rules.searchMs;
    const first = advancePveActivity(initial, activity, { untilMs: search + 1, closing: false, reserved });
    expect(first.checkpoint).toMatchObject({ potionThresholdBps: 6_000, phase: {
      kind: "fighting", combat: { potionsUsed: "1", initialInput: { autoPotion: { thresholdBps: 6_000 } } },
    } });
    expect(first.resources.hp).toBeGreaterThan(fighter.resources?.hp ?? 0);
    expect(first.consumed).toEqual([{ itemId: potion, quantity: 1n }]);

    const resumed = advancePveActivity(first.checkpoint, activity, {
      untilMs: search + 2, closing: true, reserved: [{ itemId: potion, quantity: 1n }],
    });
    const whole = advancePveActivity(initial, activity, { untilMs: search + 2, closing: true, reserved });
    expect(resumed.checkpoint).toEqual(whole.checkpoint);
    expect(resumed.consumed).toEqual([]);
    expect(whole.consumed).toEqual(first.consumed);
  });

  test("começa o próximo encontro no instante da vitória com HP, MP e recargas restantes", () => {
    const activity: PveActivityDefinition = {
      rules: { ...continuousExpeditionRules, encounterMaxMs: 2_000 },
      location: { ...greenFields, encounters: [greenFields.encounters[0]] },
      combatRules: { ...mvpExpeditionRules, hit: { baseChanceBps: 10_000, minChanceBps: 10_000, maxChanceBps: 10_000 } },
      content: {
        ...mvpExpeditionContent,
        weapons: mvpExpeditionContent.weapons.map((weapon) => weapon.id !== "apprentice-staff" ? weapon : {
          ...weapon, baseAttackIntervalMs: 1_000,
        }),
        skills: mvpExpeditionContent.skills.map((skill) => skill.id !== "fireball" || skill.kind !== "active" ? skill : {
          ...skill, ranks: skill.ranks.map((rank) => ({ ...rank, castTimeMs: 250, cooldownMs: 8_000 })),
        }),
        monsters: mvpExpeditionContent.monsters.map((monster) => monster.id !== greenFields.encounters[0].monsterId ? monster : {
          ...monster, secondaryStats: { ...monster.secondaryStats, maxHp: 1 },
        }),
      },
    };
    const fighter = character("mage", {
      level: 3,
      resources: { hp: 20, mp: maxima("mage", 3).maxMp },
      skillLoadout: { actions: [{ skillId: "fireball", rank: 2, condition: { kind: "always" } }], passives: [] },
    });
    const initial = deepFreeze(startPveActivity({ character: fighter, seed, reserved: [] }, activity));
    const search = activity.rules.searchMs;
    const first = advancePveActivity(initial, activity, { untilMs: search + 1_900, closing: false, reserved: [] });
    const record = first.lastEncounter;
    if (record === null) throw new Error("Primeiro encontro sem resultado.");
    const firstReplay = simulate(record.input, activity.combatRules, activity.content, { trace: true });
    if (firstReplay.status !== "completed") throw new Error("Primeiro encontro sem replay.");
    const player = firstReplay.finalResources.find(({ combatantId }) => combatantId === fighter.id);
    const cooldowns = firstReplay.continuity;
    if (player === undefined || cooldowns?.nextActionMs == null) throw new Error("Recursos ou recargas ausentes.");
    expect(record).toMatchObject({ encounterIndex: 0, outcome: "victory", startedAtMs: search });
    expect(cooldowns.actionsMs).toEqual([7_750]);
    const endedAt = record.startedAtMs + record.durationMs;
    expect(first.checkpoint.phase).toMatchObject({ kind: "fighting", encounterIndex: 1, startedAtMs: endedAt, combat: {
      initialInput: {
        players: [{ resources: { hp: player.hp, mp: player.mp } }],
        continuity: cooldowns,
      },
    } });
    expect(first.resources.hp).toBeLessThanOrEqual(20);
    expect(first.resources.mp).toBeLessThan(initial.resources.mp);
    const second = advancePveActivity(first.checkpoint, activity, { untilMs: endedAt + cooldowns.nextActionMs + 1, closing: false, reserved: [] });
    if (second.lastEncounter === null) throw new Error("Segundo encontro sem resultado.");
    const secondReplay = simulate(second.lastEncounter.input, activity.combatRules, activity.content, { trace: true });
    expect(secondReplay).toMatchObject({ status: "completed", durationMs: cooldowns.nextActionMs });
    expect(secondReplay).not.toMatchObject({ trace: expect.arrayContaining([expect.objectContaining({ skillId: "fireball" })]) });
    const whole = runSegments(initial, [search + 7_000], 0n, activity);
    const split = runSegments(initial, [search + 1_100, search + 1_900, search + 7_000], 0n, activity);
    expect(split.total).toEqual(whole.total);
    expect(split.last.checkpoint).toEqual(whole.last.checkpoint);
    expect(split.last.lastEncounter).toEqual(whole.last.lastEncounter);
  });

  test("encerra na morte e recupera os recursos apenas ao iniciar manualmente outra expedição", () => {
    const activity: PveActivityDefinition = {
      ...definition,
      rules: { ...expeditionActivityRules, continuousEncounters: true },
      location: { ...greenFields, encounters: [boarEncounter()] },
      content: {
        ...verticalSliceContent,
        monsters: verticalSliceContent.monsters.map((monster) => monster.id !== "wild-boar" ? monster : {
          ...monster, secondaryStats: { ...monster.secondaryStats, physicalAttack: 900, maxHp: 100_000 },
        }),
      },
    };
    const fighter = character("cleric", { resources: { hp: 1, mp: 0 } });
    const start = startPveActivity({ character: fighter, seed, reserved: [] }, activity);
    const { last } = runSegments(start, [twelveHours], 0n, activity);
    expect(last).toMatchObject({ endReason: "death", resources: { hp: 0 }, totals: { defeats: 1, victories: 0 } });
    expect(last.checkpoint).toMatchObject({ nextEncounterIndex: 1, phase: { kind: "ended" } });
    const restart = startPveActivity({ character: { ...fighter, resources: last.resources }, seed, reserved: [] }, activity);
    const { maxHp, maxMp } = maxima("cleric");
    const entered = advancePveActivity(restart, activity, { untilMs: 1, closing: false, reserved: [] });
    expect(entered).toMatchObject({ resources: { hp: maxHp, mp: maxMp }, checkpoint: { phase: { kind: "searching" } } });
  });

  test("encerra na primeira morte e permite a recuperação ao iniciar outra expedição", () => {
    const expedition: PveActivityDefinition = {
      ...definition, rules: expeditionActivityRules, location: { ...greenFields, encounters: [boarEncounter()] },
      content: {
        ...verticalSliceContent,
        monsters: verticalSliceContent.monsters.map((monster) => monster.id !== "wild-boar" ? monster : {
          ...monster, secondaryStats: { ...monster.secondaryStats, physicalAttack: 900, maxHp: 100_000 },
        }),
      },
    };
    const start = startPveActivity({ character: character("cleric"), seed, reserved: [] }, expedition);
    const { last } = runSegments(start, [twelveHours], 0n, expedition);
    expect(last).toMatchObject({ endReason: "death", resources: { hp: 0 }, totals: { defeats: 1, victories: 0 } });
    expect(last.endedAtMs).toBeLessThan(30_000);
    const segmented = runSegments(start, [1, 5_001, 30_000, twelveHours], 0n, expedition);
    expect(segmented.last.checkpoint).toEqual(last.checkpoint);
    expect(segmented.last.endReason).toBe("death");

    const restart = startPveActivity({ character: character("cleric", { resources: last.resources }), seed, reserved: [] }, expedition);
    const recovering = advancePveActivity(restart, expedition, { untilMs: 500, closing: false, reserved: [] });
    expect(recovering.checkpoint.phase).toMatchObject({ kind: "recovering", cause: "defeat" });
  });

  test("continua após empates sem morte", () => {
    const expedition = { ...definition, rules: { ...expeditionActivityRules, encounterMaxMs: 1 } };
    const start = startPveActivity({ character: character("warrior"), seed, reserved: [] }, expedition);
    const result = advancePveActivity(start, expedition, { untilMs: 23_000, closing: false, reserved: [] });
    expect(result.totals.draws).toBeGreaterThan(3);
    expect(result.endReason).toBeUndefined();
    expect(result.endedAtMs).toBeNull();
  });

  test("mantém o prazo do encontro fora do corte e conclui o empate somente ao avançar além dele", () => {
    const expedition: PveActivityDefinition = {
      ...definition,
      rules: { ...expeditionActivityRules, encounterMaxMs: 6_000, potion: { ...expeditionActivityRules.potion, hpBelowBps: 10_000 } },
      location: { ...greenFields, encounters: [boarEncounter()] },
    };
    const reserved = [{ itemId: potion, quantity: 1n }];
    const start = startPveActivity({ character: character("warrior"), seed, reserved }, expedition);
    const cutoff = expedition.rules.searchMs + expedition.rules.encounterMaxMs;
    const open = advancePveActivity(start, expedition, { untilMs: cutoff, closing: false, reserved });
    expect(open.checkpoint.phase).toMatchObject({ kind: "fighting", combat: { timeline: { nowMs: 6_000 } } });
    expect(open).toMatchObject({ totals: { draws: 0, interrupted: 0 }, consumed: [], lastEncounter: null });
    expect(open.resources.hp).toBeLessThan(maxima("warrior").maxHp);

    const closed = advancePveActivity(start, expedition, { untilMs: cutoff, closing: true, reserved });
    expect(closed).toMatchObject({
      totals: { draws: 0, interrupted: 1 }, consumed: [], lastEncounter: null, gold: 0n, experience: 0n,
    });
    expect(closed.resources).toEqual(open.resources);
    const saved: unknown = JSON.parse(JSON.stringify(open.checkpoint));
    expect(advancePveActivity(saved, expedition, { untilMs: cutoff, closing: true, reserved })).toEqual(closed);

    const continued = advancePveActivity(saved, expedition, { untilMs: cutoff + 1, closing: false, reserved });
    expect(continued).toMatchObject({
      totals: { draws: 1, interrupted: 0 },
      lastEncounter: { outcome: "draw", durationMs: expedition.rules.encounterMaxMs },
    });
    expect(continued.consumed).toEqual(reserved);
    expect(advancePveActivity(start, expedition, { untilMs: cutoff + 1, closing: false, reserved })).toEqual(continued);
  });

  test("usa a última poção e só encerra quando o próximo gatilho encontrar a reserva vazia", () => {
    const expedition: PveActivityDefinition = {
      ...definition, rules: { ...expeditionActivityRules, potion: { ...expeditionActivityRules.potion, hpBelowBps: 10_000 } },
      location: { ...greenFields, encounters: [boarEncounter()] },
    };
    const { maxHp, maxMp } = maxima("warrior");
    const fighter = character("warrior", { resources: { hp: maxHp - 1, mp: maxMp } });
    const reserved = [{ itemId: potion, quantity: 1n }];
    const start = startPveActivity({ character: fighter, seed, reserved }, expedition);
    const consumed = advancePveActivity(start, expedition, { untilMs: 1, closing: false, reserved });
    expect(consumed.consumed).toEqual(reserved);
    expect(consumed.endedAtMs).toBeNull();
    expect(consumed.checkpoint.requiresReservedPotions).toBe(true);

    const segmented = runSegments(start, [1, 9_000, 180_000], 1n, expedition);
    const continuous = runSegments(start, [180_000], 1n, expedition);
    expect(segmented.last.checkpoint).toEqual(continuous.last.checkpoint);
    expect(segmented.total).toEqual(continuous.total);
    expect(continuous.last).toMatchObject({ endReason: "supplies", totals: { victories: 1 } });
    expect(continuous.last.endedAtMs).toBeGreaterThan(1);

    const unreserved = startPveActivity({ character: fighter, seed, reserved: [] }, expedition);
    const result = advancePveActivity(unreserved, expedition, { untilMs: 1, closing: false, reserved: [] });
    expect(result.checkpoint.phase.kind).toBe("searching");
    expect(result.endReason).toBeUndefined();
  });
});
