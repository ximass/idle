import { describe, expect, test } from "vitest";
import { measureRecruits, measureWaveCell, waveReportVariants } from "../apps/simulator/src/waves.js";
import {
  autoPotionExpeditionRules,
  classGearContent,
  classGearRules,
  greenFieldsGear,
  hollowOakClearing,
  waveCombatRules,
  waveExpeditionRules,
  wavePaceParameters,
  wavePaces,
  worldContent,
  worldRules,
} from "../packages/game-content/src/index.js";
import {
  advancePveActivity,
  type PveActivityDefinition,
  simulate,
  startPveActivity,
  validatePveActivityDefinition,
} from "../packages/game-engine/src/index.js";
import type {
  CombatCheckpoint,
  PveActivityBatch,
  PveActivityCharacter,
  PveActivityCheckpoint,
  PveActivityStack,
} from "../packages/game-types/src/index.js";

const definition: PveActivityDefinition = {
  rules: waveExpeditionRules.normal, location: greenFieldsGear, combatRules: waveCombatRules, content: classGearContent,
};
const aggressive: PveActivityDefinition = { ...definition, rules: waveExpeditionRules.aggressive };
const potionId = definition.rules.potion.itemId;

/** Entrada gravada no checkpoint de combate do trecho em andamento. */
function savedTrecho(state: PveActivityCheckpoint) {
  if (state.phase.kind !== "fighting") throw new Error("Esperado trecho em andamento.");
  const { startedAtMs, combat, rewardedKills } = state.phase;
  const { initialInput, waves } = combat as CombatCheckpoint;
  if (initialInput.mode !== "pve-solo") throw new Error("Esperado trecho solo.");
  return { startedAtMs, rewardedKills, input: initialInput, defeated: waves?.defeated ?? [] };
}

function character(overrides: Partial<PveActivityCharacter> = {}): PveActivityCharacter {
  return {
    id: "hero", classId: "warrior", level: 1, experience: 0n,
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 }, modifiers: [],
    weaponId: "training-sword", skillLoadout: { actions: [], passives: [] }, resources: null, ...overrides,
  };
}

interface Run {
  checkpoint: PveActivityCheckpoint;
  gold: bigint;
  experience: bigint;
  kills: number;
  defeats: number;
  potionsUsed: bigint;
  loot: Map<string, bigint>;
  equipment: string[];
  endReason: PveActivityBatch["endReason"];
  endedAtMs: number | null;
}

/** Avança pelos cortes dados, repassando a reserva restante e o checkpoint em JSON. */
function play(cuts: readonly number[], rules = definition, seed = "seed-1", hero = character(), potions = 5n): Run {
  let available = potions;
  const reserved = (): PveActivityStack[] => [{ itemId: potionId, quantity: available }];
  const result: Run = {
    checkpoint: startPveActivity({ character: hero, seed, reserved: reserved() }, rules),
    gold: 0n, experience: 0n, kills: 0, defeats: 0, potionsUsed: 0n, loot: new Map(), equipment: [],
    endReason: undefined, endedAtMs: null,
  };
  for (const untilMs of cuts) {
    if (result.endedAtMs !== null) break;
    const batch = advancePveActivity(JSON.parse(JSON.stringify(result.checkpoint)), rules, { untilMs, closing: false, reserved: reserved() });
    result.checkpoint = batch.checkpoint;
    result.gold += batch.gold;
    result.experience += batch.experience;
    result.kills += batch.totals.victories;
    result.defeats += batch.totals.defeats;
    for (const stack of batch.consumed) {
      available -= stack.quantity;
      result.potionsUsed += stack.quantity;
    }
    for (const { itemId, quantity } of batch.loot) result.loot.set(itemId, (result.loot.get(itemId) ?? 0n) + quantity);
    result.equipment.push(...batch.equipmentGrants);
    result.endReason = batch.endReason;
    result.endedAtMs = batch.endedAtMs;
  }
  return result;
}

const horizon = 600_000;
const whole = play([horizon]);
const everyMs = (step: number) => Array.from({ length: Math.ceil(horizon / step) }, (_, index) => Math.min(horizon, (index + 1) * step));

describe("atividade em trechos de ondas", () => {
  test("sorteia as ondas pelo tamanho do grupo e pelos monstros da localidade", () => {
    const { input } = savedTrecho(play([10_000]).checkpoint);
    expect(input.waves).toMatchObject({ intervalMs: 8_000, approachMs: 3_000, maxAlive: 4, maxEngaged: 1 });
    expect(input.waves?.waves).toHaveLength(4);
    for (const wave of input.waves?.waves ?? []) expect([1, 2]).toContain(wave.length);
    expect(input.enemies.map(({ id }) => id)).toEqual(input.waves?.waves.flat());
    expect(input.maxDurationMs).toBe(600_000);
  });

  test("recompensa cada abate assim que ele acontece", () => {
    const { rewardedKills, defeated } = savedTrecho(play([10_000]).checkpoint);
    expect(rewardedKills).toBe(defeated.length);
    let kills = 0;
    let untilMs = 0;
    while (kills === 0) {
      untilMs += 500;
      kills = play([untilMs]).kills;
    }
    const first = play([untilMs]);
    expect(first.checkpoint.phase.kind).toBe("fighting");
    expect(first.gold).toBeGreaterThan(0n);
    expect(first.experience).toBeGreaterThan(0n);
  });

  test.each([1_999, 3_000, 7_777, 60_000])("segmentar a cada %i ms não muda recompensas nem checkpoint", (step) => {
    expect(play(everyMs(step))).toEqual(whole);
  });

  test("cortes nos instantes exatos de cada queda e surgimento não duplicam recompensa", () => {
    // Primeiro trecho: reproduz o combate e corta antes, no instante e depois de cada evento de campo.
    const { startedAtMs, input } = savedTrecho(play([4_001]).checkpoint);
    const trace = simulate(
      { ...input, consumables: input.consumables.map(({ itemId, quantity }) => ({ itemId, quantity: BigInt(quantity) })) },
      waveCombatRules, classGearContent, { trace: true },
    );
    if (trace.status !== "completed") throw new Error(trace.message);
    const instants = (trace.trace ?? [])
      .filter((event) => event.kind === "knockout" || event.kind === "presence")
      .map((event) => startedAtMs + event.atMs);
    expect(instants.length).toBeGreaterThan(5);
    const cuts = [...new Set(instants.flatMap((atMs) => [atMs, atMs + 1]))].sort((a, b) => a - b);
    expect(play([...cuts.filter((atMs) => atMs < horizon), horizon])).toEqual(whole);
  });

  test("morte no meio do trecho mantém as recompensas dos abates", () => {
    const run = play([horizon], aggressive);
    expect(run.endReason).toBe("death");
    expect(run.defeats).toBe(1);
    expect(run.kills).toBeGreaterThan(0);
    expect(run.gold).toBeGreaterThan(0n);
    expect(run.checkpoint.resources.hp).toBe(0);
    expect(play(everyMs(500), aggressive)).toEqual(run);
  });

  test("encerrar no meio do trecho paga só os abates feitos (D-286)", () => {
    const open = play([30_000]);
    const reserved = [{ itemId: potionId, quantity: 5n - open.potionsUsed }];
    const closed = advancePveActivity(open.checkpoint, definition, { untilMs: 30_000, closing: true, reserved });
    expect(closed.totals).toEqual({ victories: 0, defeats: 0, draws: 0, interrupted: 1 });
    expect(closed.gold).toBe(0n);
    expect(closed.experience).toBe(0n);
  });

  test("XP e vitórias contam um por monstro, e o nível vale no trecho seguinte", () => {
    const run = play([horizon], definition, "seed-levels", character(), 10n);
    expect(run.kills).toBeGreaterThan(5);
    expect(run.experience).toBeGreaterThanOrEqual(BigInt(run.kills) * 10n);
    expect(run.experience).toBeLessThanOrEqual(BigInt(run.kills) * 16n);
    expect(run.checkpoint.character.experience).toBe(run.experience.toString());
  });

  test("recusa abates já pagos adulterados", () => {
    const open = play([30_000]);
    const state = JSON.parse(JSON.stringify(open.checkpoint));
    expect(state.phase.rewardedKills).toBeGreaterThan(0);
    const reserved = [{ itemId: potionId, quantity: 5n - open.potionsUsed }];
    const input = { untilMs: 40_000, closing: false, reserved };
    for (const rewardedKills of [0, state.phase.rewardedKills + 1, undefined]) {
      const tampered = { ...state, phase: { ...state.phase, rewardedKills } };
      if (rewardedKills === undefined) delete tampered.phase.rewardedKills;
      expect(() => advancePveActivity(tampered, definition, input)).toThrow(/rewardedKills/);
    }
  });

  test("os ritmos têm versões próprias e um checkpoint não troca de ritmo", () => {
    expect(new Set(wavePaces.map((pace) => waveExpeditionRules[pace].version)).size).toBe(3);
    const state = play([1_000]).checkpoint;
    expect(() => advancePveActivity(state, aggressive, { untilMs: 2_000, closing: false, reserved: [] })).toThrow(/activityVersion/);
  });

  test("valida a combinação de regras, motor e localidade", () => {
    const invalid: PveActivityDefinition[] = [
      { ...definition, combatRules: classGearRules },
      { rules: waveExpeditionRules.normal, location: hollowOakClearing, combatRules: { ...worldRules, versions: { ...worldRules.versions, engineVersion: "0.1.0-experimental.8" } }, content: worldContent },
      { ...definition, rules: { ...definition.rules, waves: { ...wavePaceParameters.normal, maxAlive: 1 } } },
    ];
    for (const candidate of invalid) expect(() => validatePveActivityDefinition(candidate)).toThrow(/waves/);
    expect(() => validatePveActivityDefinition({ ...definition, rules: autoPotionExpeditionRules, combatRules: classGearRules })).not.toThrow();
  });
});

describe("medição das ondas no simulador", () => {
  test("mede o executor atual e os ritmos de forma determinística", () => {
    expect(waveReportVariants.map(({ id }) => id)).toEqual(["current", ...wavePaces]);
    for (const { definition: variant } of waveReportVariants) {
      const options = { definition: variant, classId: "warrior", level: 5, hours: 1, baseSeed: "test", potions: { reserve: 10n } } as const;
      const measure = measureWaveCell(options);
      expect(measureWaveCell(options)).toEqual(measure);
      expect(measure.kills).toBeGreaterThan(0);
      expect(measure.goldPerHour).toBeGreaterThan(0);
      expect(measure.maxEnemiesOnField).toBeLessThanOrEqual(variant.rules.waves?.maxAlive ?? 1);
    }
  });

  test("o recruta do ritmo normal chega a 5 abates nas classes sem cura fraca", () => {
    expect(measureRecruits(definition, "warrior", 20, "test", { reserve: 5n }).atLeastFiveKills).toBeGreaterThanOrEqual(0.8);
  });
});
