import { createHash } from "node:crypto";
import { describe, expect, test } from "vitest";
import {
  autoPotionDungeonRules, classGearContent, classGearRules, fangDenClassGear, soloReferenceBuilds, waveCombatRules,
} from "../packages/game-content/src/index.js";
import {
  advanceCombat, advancePveParty, experienceForLevel, type PveActivityDefinition, resumeCombat, simulate, startPveParty,
  validatePveActivityDefinition,
} from "../packages/game-engine/src/index.js";
import type {
  ClassId, CombatPosition, CombatTraceEvent, DungeonDefinition, DungeonRoom, DungeonRoomEnemy, DungeonStage, PveActivityStack,
  PveParty, PvePartyBatch, PvePartyCharacter, PvePartyCheckpoint, PveTrioInput, SimulationResult,
} from "../packages/game-types/src/index.js";

// Salas em ondas da dungeon (D-349). As salas abaixo são fixtures deste teste, não conteúdo do jogo.

const wolf: DungeonRoomEnemy = { monsterId: "den-wolf" };
const boar: DungeonRoomEnemy = { monsterId: "bristleback-boar" };
const tusk: DungeonRoomEnemy = { monsterId: "ancient-tusk" };

function room(first: readonly DungeonRoomEnemy[], overrides: Partial<DungeonRoom> = {}): DungeonRoom {
  return { waves: [first, [wolf, wolf]], intervalMs: 8_000, approachMs: 3_000, maxAlive: 5, maxEngaged: 3, ...overrides };
}

const rooms = [
  room([wolf, { ...wolf, position: "middle" }, { ...wolf, position: "rear" }]),
  room([boar, wolf, wolf]),
  room([boar, boar, wolf]),
  room([tusk, { ...wolf, position: "middle" }, { ...wolf, position: "rear" }]),
] as const;

function withRooms(plans: readonly (DungeonRoom | undefined)[]): DungeonDefinition {
  const stage = (value: DungeonStage, index: number): DungeonStage => {
    const plan = plans[index];
    return plan === undefined ? value : { ...value, maxDurationMs: 120_000, room: plan };
  };
  const [first, ...rest] = fangDenClassGear.stages;
  return {
    ...fangDenClassGear,
    stages: [stage(first, 0), ...rest.map((value, index) => stage(value, index + 1))],
    boss: stage(fangDenClassGear.boss, fangDenClassGear.stages.length),
  };
}

const classic: PveActivityDefinition = {
  location: fangDenClassGear, rules: autoPotionDungeonRules, combatRules: classGearRules, content: classGearContent,
};
const definition: PveActivityDefinition = {
  location: withRooms(rooms), rules: { ...autoPotionDungeonRules, version: "pve-dungeon-rooms-test" },
  combatRules: waveCombatRules, content: classGearContent,
};
const potion = definition.rules.potion.itemId;
const noPoints = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };

function member(classId: ClassId, position: CombatPosition, level = 9): PvePartyCharacter {
  const { weaponId, actions } = soloReferenceBuilds[classId];
  const passive = classGearContent.skills.find((skill) => skill.kind === "passive" && skill.requiredLevel <= level
    && skill.owner.kind === "class" && skill.owner.classId === classId);
  return {
    id: classId, classId, position, level, weaponId, experience: experienceForLevel(level, definition.rules.experienceCurve),
    allocated: { ...noPoints, vitality: (level - 1) * 2 }, modifiers: [], resources: null,
    skillLoadout: {
      actions: actions.map((action) => ({ ...action, rank: 1 })),
      passives: passive === undefined ? [] : [{ skillId: passive.id, rank: 1 }],
    },
  };
}

function partyOf(classes: readonly [ClassId, ClassId, ClassId] = ["warrior", "mage", "archer"]): PveParty {
  const [front, middle, rear] = classes;
  return [member(front, "front"), member(middle, "middle"), member(rear, "rear")];
}

interface Run {
  checkpoint: PvePartyCheckpoint;
  gold: bigint;
  victories: number;
  failures: number;
  clears: number;
  potionsUsed: bigint;
  loot: Map<string, bigint>;
  equipment: string[];
}

/** Avança pelos cortes dados, repassando a reserva restante e o checkpoint em JSON. */
function play(cuts: readonly number[], rules = definition, seed = "rooms", potions = 6n, onBatch?: (batch: PvePartyBatch) => void): Run {
  let available = potions;
  const reserved = (): PveActivityStack[] => [{ itemId: potion, quantity: available }];
  const result: Run = {
    checkpoint: startPveParty({ party: partyOf(), seed, reserved: reserved() }, rules),
    gold: 0n, victories: 0, failures: 0, clears: 0, potionsUsed: 0n, loot: new Map(), equipment: [],
  };
  for (const untilMs of cuts) {
    const batch = advancePveParty(JSON.parse(JSON.stringify(result.checkpoint)), rules, { untilMs, closing: false, reserved: reserved() });
    onBatch?.(batch);
    result.checkpoint = batch.checkpoint;
    result.gold += batch.gold;
    result.victories += batch.totals.victories;
    result.failures += batch.totals.defeats + batch.totals.draws;
    result.clears += batch.clears ?? 0;
    for (const stack of batch.consumed) {
      available -= stack.quantity;
      result.potionsUsed += stack.quantity;
    }
    for (const { itemId, quantity } of batch.loot) result.loot.set(itemId, (result.loot.get(itemId) ?? 0n) + quantity);
    result.equipment.push(...batch.equipmentGrants);
    for (const current of batch.members) expect(current.experience).toBe(0n);
    if (batch.endedAtMs !== null) break;
  }
  return result;
}

/** Cada sala concluída, na ordem, com o lote que a concluiu. */
function finishedRooms(count: number, rules = definition, seed = "rooms") {
  let checkpoint: unknown = startPveParty({ party: partyOf(), seed, reserved: [] }, rules);
  const records: { record: NonNullable<PvePartyBatch["lastEncounter"]>; batch: PvePartyBatch }[] = [];
  for (let at = 500; records.length < count; at += 500) {
    const batch = advancePveParty(checkpoint, rules, { untilMs: at, closing: false, reserved: [] });
    checkpoint = batch.checkpoint;
    if (batch.lastEncounter !== null) records.push({ record: batch.lastEncounter, batch });
    if (batch.endedAtMs !== null || at > 3_600_000) break;
  }
  return records;
}

function firstRoomInput(): PveTrioInput {
  const [first] = finishedRooms(1);
  if (first === undefined) throw new Error("Nenhuma sala concluída.");
  return first.record.input;
}

type Completed = Extract<SimulationResult, { status: "completed" }>;

function run(input: PveTrioInput): Completed {
  const result = simulate(input, waveCombatRules, classGearContent, { trace: true });
  if (result.status !== "completed") throw new Error(`${result.reason}: ${result.message}`);
  return result;
}

/** Combate em passos até o fim, com o checkpoint em JSON; devolve o resultado e o trace concatenado. */
function segmented(input: PveTrioInput, cuts: readonly number[]) {
  let step = advanceCombat(input, waveCombatRules, classGearContent, 0, { trace: true });
  const trace: CombatTraceEvent[] = [];
  const collect = () => { if (step.status !== "technical-failure") trace.push(...(step.trace ?? [])); };
  collect();
  for (const untilMs of [...cuts, input.maxDurationMs]) {
    if (step.status !== "in-progress") break;
    step = resumeCombat(JSON.parse(JSON.stringify(step.checkpoint)), waveCombatRules, classGearContent, untilMs, { trace: true });
    collect();
  }
  if (step.status !== "completed") throw new Error(`Esperado fim, recebido ${step.status}.`);
  return { ...step, trace };
}

const eventCuts = (result: Completed) => [...new Set((result.trace ?? []).flatMap(({ atMs }) => [atMs, atMs + 1]))].sort((a, b) => a - b);
const heroActions = (result: Completed) => (result.trace ?? []).flatMap((event) =>
  event.kind === "basic-attack" && !event.attackerId.startsWith("encounter-enemy") ? [{ actor: event.attackerId, atMs: event.atMs }]
    : event.kind === "skill" && !event.actorId.startsWith("encounter-enemy") ? [{ actor: event.actorId, atMs: event.atMs }] : []);

describe("definição de sala", () => {
  const boss = fangDenClassGear.stages.length;
  const invalid = (index: number, plan: DungeonRoom, rules = definition) => () => validatePveActivityDefinition({
    ...rules, location: withRooms(rooms.map((value, current) => (current === index ? plan : value))),
  });

  test("aceita as salas e a dungeon sem salas", () => {
    expect(() => validatePveActivityDefinition(definition)).not.toThrow();
    expect(() => validatePveActivityDefinition({ ...definition, location: fangDenClassGear })).not.toThrow();
  });

  test.each<[string, number, DungeonRoom, RegExp]>([
    ["sem ondas", 0, room([wolf], { waves: [] }), /room\.waves/],
    ["onda vazia", 0, room([wolf], { waves: [[wolf], []] }), /waves\[1\]/],
    ["monstro desconhecido", 0, room([wolf, { monsterId: "dragon" }]), /monsterId/],
    ["posição desconhecida", 0, room([{ ...wolf, position: "flank" as CombatPosition }]), /position/],
    ["inimigos demais", 0, room([wolf], { waves: Array.from({ length: 34 }, () => [wolf, wolf, wolf]) }), /demais/],
    ["onda maior que maxAlive", 0, room([wolf, wolf, wolf], { maxAlive: 2 }), /maxAlive/],
    ["sem vaga de ataque", 0, room([wolf], { maxEngaged: 0 }), /maxEngaged/],
    ["intervalo nulo", 0, room([wolf], { intervalMs: 0 }), /intervalMs/],
    ["chegada além do prazo", 0, room([wolf], { approachMs: 120_000 }), /approachMs/],
    ["monstro da etapa ausente", 1, room([wolf]), /monstro da etapa/],
    ["chefe fora da primeira onda", boss, room([wolf], { waves: [[wolf], [tusk]] }), /primeira onda/],
  ])("recusa %s", (_name, index, plan, message) => {
    expect(invalid(index, plan)).toThrow(message);
  });

  test("exige o motor de ondas", () => {
    expect(() => validatePveActivityDefinition({ ...definition, combatRules: classGearRules })).toThrow(/sem ondas/);
  });
});

describe("combate da sala", () => {
  test("a composição vem da definição, com posições fixas e o prazo contado desde o início da sala", () => {
    const records = finishedRooms(4).map(({ record }) => record);
    expect(records.map(({ stageIndex }) => stageIndex)).toEqual([0, 1, 2, 3]);
    expect(records.map(({ monsterId }) => monsterId)).toEqual(["den-wolf", "bristleback-boar", "bristleback-boar", "ancient-tusk"]);
    for (const [index, { input, encounterIndex, durationMs }] of records.entries()) {
      const plan = rooms[index] as DungeonRoom;
      expect(input.mode).toBe("pve-trio");
      expect(input.seed).toBe(`rooms:${encounterIndex}`);
      expect(input.maxDurationMs).toBe(120_000);
      expect(durationMs).toBeGreaterThan(plan.approachMs);
      expect(input.enemies.map(({ monsterId, position }) => [monsterId, position]))
        .toEqual(plan.waves.flat().map(({ monsterId, position = "front" }) => [monsterId, position]));
      expect(input.waves?.waves.flat()).toEqual(input.enemies.map(({ id }) => id));
      expect(input.waves?.waves.map((wave) => wave.length)).toEqual(plan.waves.map((wave) => wave.length));
      expect(input.waves).toMatchObject({ intervalMs: 8_000, approachMs: 3_000, maxAlive: 5, maxEngaged: 3 });
    }
    // Sem sorteio de composição: outra semente monta a mesma sala.
    const [other] = finishedRooms(1, definition, "other-seed");
    expect(other?.record.input.enemies).toEqual(records[0]?.input.enemies);
  });

  test("os heróis sem alvo aguardam e agem juntos na chegada", () => {
    const input = firstRoomInput();
    const slow: PveTrioInput = { ...input, waves: { ...input.waves as NonNullable<PveTrioInput["waves"]>, approachMs: 10_000 } };
    const step = advanceCombat(slow, waveCombatRules, classGearContent, 9_000);
    if (step.status !== "in-progress") throw new Error("Esperado combate em andamento.");
    const heroes = step.checkpoint.combatants.filter(({ combatantId }) => !combatantId.startsWith("encounter-enemy"));
    expect(heroes.map(({ waitingForTarget }) => waitingForTarget)).toEqual([true, true, true]);
    expect(step.checkpoint.random).toMatchObject(
      (advanceCombat(slow, waveCombatRules, classGearContent, 0) as typeof step).checkpoint.random,
    );
    const result = run(slow);
    expect(new Set(heroActions(result).filter(({ atMs }) => atMs === 10_000).map(({ actor }) => actor)).size).toBe(3);
    expect(heroActions(result).every(({ atMs }) => atMs >= 10_000)).toBe(true);
  });

  test("cura aliados sem inimigo em campo, ignora quem caiu e divide a reserva de poções", () => {
    const party = startPveParty({ party: partyOf(["warrior", "cleric", "archer"]), seed: "rooms", reserved: [] }, definition);
    const opened = advancePveParty(party, definition, { untilMs: 60_000, closing: false, reserved: [] }).lastEncounter?.input;
    if (opened === undefined) throw new Error("Sala não concluída.");
    const [warrior, healer, archer] = opened.players;
    const hurt: PveTrioInput = {
      ...opened,
      players: [
        { ...warrior, resources: { hp: 20, mp: warrior.resources.mp } },
        { ...healer, build: { ...healer.build, actions: [{ skillId: "heal", rank: 1, condition: { kind: "ally-hp-below", thresholdBps: 9_000 } }] } },
        { ...archer, resources: { hp: 0, mp: 0 } },
      ],
      waves: { ...opened.waves as NonNullable<PveTrioInput["waves"]>, approachMs: 20_000 },
      consumables: [{ itemId: potion, quantity: 1n }],
      autoPotion: { itemId: potion, thresholdBps: 5_000, healBps: 4_000 },
    };
    const result = run(hurt);
    expect(result.potionsUsed).toBe("1");
    const early = heroActions(result).filter(({ atMs }) => atMs < 20_000);
    expect(early.length).toBeGreaterThan(0);
    expect(new Set(early.map(({ actor }) => actor))).toEqual(new Set(["cleric"]));
    expect(heroActions(result).some(({ actor }) => actor === "archer")).toBe(false);
    expect(segmented(hurt, eventCuts(result))).toEqual(result);
  });

  test("contínuo, segmentado em cada evento, com e sem trace, sem alterar a entrada", () => {
    for (const { record } of finishedRooms(4)) {
      const { input } = record;
      const before = structuredClone(input);
      const result = run(input);
      expect(run(input)).toEqual(result);
      expect(simulate(input, waveCombatRules, classGearContent)).toEqual({ ...result, trace: undefined });
      expect(segmented(input, eventCuts(result))).toEqual(result);
      expect(input).toEqual(before);
      expect(result.durationMs).toBe(record.durationMs);
    }
  });
});

describe("atividade com salas", () => {
  const horizon = 600_000;
  const whole = play([horizon]);
  const everyMs = (step: number) => Array.from({ length: Math.ceil(horizon / step) }, (_, index) => Math.min(horizon, (index + 1) * step));

  test.each([1_999, 7_777, 60_000])("segmentar a cada %i ms não muda recompensas, sorteios nem checkpoint", (step) => {
    expect(play(everyMs(step))).toEqual(whole);
    expect(whole.clears).toBeGreaterThan(2);
  });

  test("cortes nos instantes exatos de cada evento da sala", () => {
    const [first, second] = finishedRooms(2);
    if (first === undefined || second === undefined) throw new Error("Salas ausentes.");
    const cuts = [first, second].flatMap(({ record }) =>
      eventCuts(run(record.input)).map((atMs) => record.startedAtMs + atMs));
    expect(play([...new Set([...cuts, horizon])].sort((a, b) => a - b))).toEqual(whole);
  });

  test("não altera o checkpoint recebido", () => {
    const state = play([9_000]).checkpoint;
    const before = JSON.stringify(state);
    advancePveParty(state, definition, { untilMs: 30_000, closing: false, reserved: [{ itemId: potion, quantity: 6n }] });
    expect(JSON.stringify(state)).toBe(before);
  });

  test("a sala paga uma vez, quando todas as ondas caem, sem XP nem recompensa por abate", () => {
    for (const { record, batch } of finishedRooms(8)) {
      const stage = [...rooms.keys()][record.stageIndex ?? -1] as number;
      const rewards = [...fangDenClassGear.stages, fangDenClassGear.boss][stage] as DungeonStage;
      expect(batch.totals.victories).toBe(1);
      expect(batch.gold).toBeGreaterThanOrEqual(BigInt(rewards.gold.min));
      expect(batch.gold).toBeLessThanOrEqual(BigInt(rewards.gold.max));
      expect(batch.clears).toBe(stage === 3 ? 1 : 0);
      expect(batch.dungeonHighestStage).toBe(stage);
      expect(batch.members.map(({ experience }) => experience)).toEqual([0n, 0n, 0n]);
    }
  });

  test("os sorteios da recompensa são os da etapa sem sala", () => {
    const rewardsOf = (rules: PveActivityDefinition) => {
      const records = finishedRooms(8, rules);
      return { gold: records.map(({ batch }) => batch.gold), loot: records.map(({ batch }) => batch.loot),
        random: records.at(-1)?.batch.checkpoint.random };
    };
    expect(rewardsOf(definition)).toEqual(rewardsOf(classic));
  });

  test("etapa sem sala no motor de ondas se comporta como antes", () => {
    const upgraded: PveActivityDefinition = { ...classic, combatRules: waveCombatRules };
    const strip = (value: unknown) => JSON.parse(JSON.stringify(value, (key, item: unknown) =>
      key === "engineVersion" ? undefined : typeof item === "bigint" ? `${item}n` : item));
    for (const cut of [30_000, horizon]) expect(strip(play([cut], upgraded))).toEqual(strip(play([cut], classic)));
  });

  test("encerrar no meio da sala não paga nada, mesmo com inimigos já derrotados", () => {
    let untilMs = 1_000;
    let state = play([untilMs]).checkpoint;
    const fallen = (checkpoint: PvePartyCheckpoint) => checkpoint.phase.kind === "fighting"
      ? (checkpoint.phase.combat as { waves: { defeated: string[] } }).waves.defeated.length : 0;
    while (fallen(state) === 0) {
      untilMs += 250;
      state = play([untilMs]).checkpoint;
    }
    expect(state.phase).not.toHaveProperty("rewardedKills");
    const closed = advancePveParty(state, definition, { untilMs, closing: true, reserved: [{ itemId: potion, quantity: 6n }] });
    expect(closed.totals).toEqual({ victories: 0, defeats: 0, draws: 0, interrupted: 1 });
    expect([closed.gold, closed.loot, closed.equipmentGrants, closed.clears]).toEqual([0n, [], [], 0]);
    expect(closed.checkpoint.stageIndex).toBe(0);
  });

  test("o prazo do chefe conta desde o início da sala e o empate falha a run sem pagar a sala", () => {
    const [, , , bossRoom] = finishedRooms(4);
    const limit = (bossRoom?.record.durationMs ?? 0) - 1;
    const location = withRooms(rooms);
    const short: PveActivityDefinition = { ...definition, location: { ...location, boss: { ...location.boss, maxDurationMs: limit } } };
    const [, , , drawn] = finishedRooms(4, short);
    expect(drawn?.record).toMatchObject({ outcome: "draw", durationMs: limit, stageIndex: 3 });
    expect(drawn?.batch.totals).toEqual({ victories: 0, defeats: 0, draws: 1, interrupted: 0 });
    expect(drawn?.batch.gold).toBe(0n);
    expect(drawn?.batch.checkpoint).toMatchObject({ stageIndex: 0, consecutiveFailures: 1 });
  });

  test("três runs perdidas na sala do chefe encerram a atividade, com testemunha e o trio restaurado", () => {
    const content = {
      ...classGearContent,
      monsters: classGearContent.monsters.map((monster) => monster.id !== "ancient-tusk" ? monster
        : { ...monster, secondaryStats: { ...monster.secondaryStats, physicalAttack: 900 } }),
    };
    const records = finishedRooms(12, { ...definition, content });
    expect(records.map(({ record }) => record.outcome))
      .toEqual(Array.from({ length: 3 }, () => ["victory", "victory", "victory", "defeat"]).flat());
    expect(records.at(-1)?.batch).toMatchObject({ endReason: "defeat-limit", checkpoint: { stageIndex: 0, consecutiveFailures: 3 } });
    expect(records.at(-1)?.batch.dungeonRuns).toEqual([expect.objectContaining({
      runStart: 8, reachedStage: 3, completedStages: [3], outcome: "defeat",
    })]);
    // A run perdida restaura o trio, como nas etapas sem sala.
    const lost = records[3];
    expect(lost?.batch.members.map(({ resources }) => resources.hp))
      .toEqual(lost?.record.input.players.map(({ secondaryStats }) => secondaryStats.maxHp));
  });

  test("os recursos passam de uma sala à outra e a run concluída restaura o trio", () => {
    const records = finishedRooms(4);
    for (const [index, { record }] of records.entries()) {
      const previous = records[index - 1]?.batch;
      if (previous === undefined) continue;
      expect(record.input.players.map(({ resources }) => resources)).toEqual(previous.members.map(({ resources }) => resources));
    }
    const last = records.at(-1)?.batch.members ?? [];
    const full = records[0]?.record.input.players.map(({ secondaryStats }) => ({ hp: secondaryStats.maxHp, mp: secondaryStats.maxMp }));
    expect(last.map(({ resources }) => resources)).toEqual(full);
  });

  test("recusa checkpoint adulterado", () => {
    const state = play([9_000]).checkpoint;
    expect(state.phase.kind).toBe("fighting");
    const tampered = (change: (copy: ReturnType<typeof JSON.parse>) => void) => () => {
      const copy = JSON.parse(JSON.stringify(state));
      change(copy);
      advancePveParty(copy, definition, { untilMs: 20_000, closing: false, reserved: [{ itemId: potion, quantity: 6n }] });
    };
    expect(tampered(() => {})).not.toThrow();
    expect(tampered((copy) => { copy.phase.combat.initialInput.enemies[0].monsterId = "bristleback-boar"; })).toThrow(/nível|sala/);
    expect(tampered((copy) => { copy.phase.combat.initialInput.enemies[0].position = "rear"; })).toThrow(/sala/);
    expect(tampered((copy) => { copy.phase.combat.initialInput.waves.intervalMs = 9_000; })).toThrow(/sala|waves/);
    expect(tampered((copy) => { delete copy.phase.combat.initialInput.waves; delete copy.phase.combat.waves; })).toThrow();
    expect(tampered((copy) => { copy.phase.combat.waves.spawnTimesMs = [0, 1]; })).toThrow(/waves|arrive|chegada/);
    expect(tampered((copy) => { copy.phase.combat.waves.defeated = ["encounter-enemy-05"]; })).toThrow(/defeated/);
    expect(tampered((copy) => { copy.phase.rewardedKills = 0; })).toThrow(/rewardedKills/);
    expect(tampered((copy) => { copy.stageIndex = 1; })).toThrow(/sala/);
  });
});

describe("dungeon sem salas", () => {
  /** Digest sha256 truncado dos lotes do Covil vigente, gerado com o motor anterior às salas em ondas. */
  test("o resultado histórico do Covil com poção automática não muda", () => {
    const cuts = [1, 90_000, 600_001, 3_600_000];
    const results = ["seed-a", "seed-b"].map((seed) => {
      const batches: PvePartyBatch[] = [];
      play(cuts, classic, seed, 6n, (batch) => batches.push(batch));
      return batches;
    });
    const text = JSON.stringify(results, (_key, item: unknown) => (typeof item === "bigint" ? `${item}n` : item));
    expect(createHash("sha256").update(text).digest("hex").slice(0, 16)).toBe("02bc02110f90c808");
  });
});
