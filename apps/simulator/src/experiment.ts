import { createRandomState, simulate, simulateDiagnosticDuel } from "@medieval-rpg/game-engine";
import type { CombatSide, SimulationResult } from "@medieval-rpg/game-types";
import type { Scenario } from "./scenarios.js";

const seedDerivation = "simulator-combat-seed-v1";
const confidence = 0.95;

type Completed = Extract<SimulationResult, { status: "completed" }>;
type Failure = Omit<Extract<SimulationResult, { status: "technical-failure" }>, "status"> & {
  readonly index: number;
  readonly seed: string;
};
type TrialTrace = Pick<Completed, "outcome" | "durationMs"> & {
  readonly index: number;
  readonly seed: string;
  readonly referenceSide: CombatSide;
  readonly events: NonNullable<Completed["trace"]>;
};

export function deriveTrialSeed(baseSeed: string, scenarioId: string, index: number): string {
  const state = createRandomState(baseSeed, seedDerivation, scenarioId, String(index));
  return state.words.map((word) => word.toString(16).padStart(8, "0")).join("");
}

export function runTrial(
  scenario: Scenario,
  baseSeed: string,
  index: number,
  trace: boolean,
): { seed: string; referenceSide: CombatSide; result: SimulationResult } {
  const seed = deriveTrialSeed(baseSeed, scenario.id, index);
  const { input, rules, content } = scenario;
  const options = { trace, measureControl: true };
  const swap = index % 2 !== 0;
  const referenceSide = swap ? "defenders" : "attackers";
  if (!("mode" in input)) {
    const [attacker, defender] = swap
      ? [input.defender, input.attacker]
      : [input.attacker, input.defender];
    return {
      seed,
      referenceSide,
      result: simulateDiagnosticDuel({ ...input, seed, attacker, defender }, rules, content, options),
    };
  }
  if (input.mode === "pvp-trio") {
    const [attackers, defenders] = swap
      ? [input.defenders, input.attackers]
      : [input.attackers, input.defenders];
    return {
      seed,
      referenceSide,
      result: simulate({ ...input, seed, attackers, defenders }, rules, content, options),
    };
  }
  return {
    seed,
    referenceSide: "players",
    result: simulate({ ...input, seed }, rules, content, options),
  };
}

function teamIds(input: Scenario["input"]): [readonly string[], readonly string[]] {
  const ids = (members: readonly { readonly id: string }[]) => members.map(({ id }) => id);
  if (!("mode" in input)) return [[input.attacker.id], [input.defender.id]];
  if (input.mode === "pvp-trio") return [ids(input.attackers), ids(input.defenders)];
  return [ids(input.players), ids(input.enemies)];
}

interface TeamTotals {
  readonly combatantIds: readonly string[];
  damage: bigint;
  finalMana: bigint;
  healing?: bigint;
  overheal?: bigint;
  manaSpent?: bigint;
  controlledMs?: bigint;
}

function collectTeamMetrics(
  totals: TeamTotals,
  combatantIds: ReadonlySet<string>,
  result: Completed,
): void {
  for (const actor of result.metrics.combatants) {
    if (!combatantIds.has(actor.combatantId)) continue;
    totals.damage += BigInt(actor.damageDealt);
    if (actor.healingDone !== undefined) {
      totals.healing = (totals.healing ?? 0n) + BigInt(actor.healingDone);
    }
    if (actor.overheal !== undefined) {
      totals.overheal = (totals.overheal ?? 0n) + BigInt(actor.overheal);
    }
    if (actor.manaSpent !== undefined) {
      totals.manaSpent = (totals.manaSpent ?? 0n) + BigInt(actor.manaSpent);
    }
    if (actor.controlledMs !== undefined) {
      totals.controlledMs = (totals.controlledMs ?? 0n) + BigInt(actor.controlledMs);
    }
  }
  for (const actor of result.finalResources) {
    if (combatantIds.has(actor.combatantId)) totals.finalMana += BigInt(actor.mp);
  }
}

function rate(total: bigint | undefined, denominator: number): number | null {
  return total !== undefined && denominator > 0 ? Number(total) / denominator : null;
}

function summarizeTeam(totals: TeamTotals, sample: number, totalDurationMs: bigint) {
  const elapsedMs = Number(totalDurationMs);
  return {
    combatantIds: totals.combatantIds,
    dps: rate(totals.damage, elapsedMs / 1_000),
    hps: rate(totals.healing, elapsedMs / 1_000),
    overhealPerRun: rate(totals.overheal, sample),
    manaSpentPerRun: rate(totals.manaSpent, sample),
    finalManaPerRun: rate(totals.finalMana, sample),
    controlledMsPerRun: rate(totals.controlledMs, sample),
    controlledShare: rate(totals.controlledMs, elapsedMs * totals.combatantIds.length),
    consumableCostPerRun: null,
  };
}

export function summarizeDurations(samples: number[], totalMs: bigint) {
  samples.sort((first, second) => first - second);
  const percentile = (p: number) => samples[Math.ceil(samples.length * p) - 1] ?? null;
  return {
    samples: samples.length,
    meanMs: rate(totalMs, samples.length),
    p50Ms: percentile(0.5),
    p90Ms: percentile(0.9),
    p95Ms: percentile(0.95),
  };
}

export function summarizeScore(wins: number, draws: number, sample: number) {
  const score = sample === 0 ? null : (wins + 0.5 * draws) / sample;
  const radius = Math.sqrt(Math.log(2 / (1 - confidence)) / (2 * sample));
  return {
    value: score,
    interval: {
      method: "hoeffding",
      confidence,
      lower: score === null ? null : Math.max(0, score - radius),
      upper: score === null ? null : Math.min(1, score + radius),
    },
  };
}

export function runExperiment(
  scenario: Scenario,
  { baseSeed, runs, trace }: { baseSeed: string; runs: number; trace: boolean },
) {
  if (!Number.isSafeInteger(runs) || runs < 1) {
    throw new RangeError("O número de execuções deve ser um inteiro positivo em faixa segura.");
  }
  const [referenceIds, opponentIds] = teamIds(scenario.input);
  const reference: TeamTotals = { combatantIds: referenceIds, damage: 0n, finalMana: 0n };
  const opponent: TeamTotals = { combatantIds: opponentIds, damage: 0n, finalMana: 0n };
  const referenceMembers = new Set(referenceIds);
  const opponentMembers = new Set(opponentIds);
  const technicalFailures: Failure[] = [];
  const traces: TrialTrace[] | null = trace ? [] : null;
  const durations: number[] = [];
  const wins: number[] = [];
  const losses: number[] = [];
  let totalDurationMs = 0n;
  let totalWinMs = 0n;
  let totalLossMs = 0n;
  let draws = 0;
  let timeoutDraws = 0;

  for (let index = 0; index < runs; index += 1) {
    const { seed, referenceSide, result } = runTrial(scenario, baseSeed, index, trace);
    if (result.status === "technical-failure") {
      technicalFailures.push({ index, seed, reason: result.reason, message: result.message });
      continue;
    }
    const { durationMs, outcome } = result;
    const elapsedMs = BigInt(durationMs);
    durations.push(durationMs);
    totalDurationMs += elapsedMs;
    if (outcome.kind === "draw") {
      draws += 1;
      if (durationMs === scenario.input.maxDurationMs) timeoutDraws += 1;
    } else if (outcome.winner === referenceSide) {
      wins.push(durationMs);
      totalWinMs += elapsedMs;
    } else {
      losses.push(durationMs);
      totalLossMs += elapsedMs;
    }
    collectTeamMetrics(reference, referenceMembers, result);
    collectTeamMetrics(opponent, opponentMembers, result);
    if (result.trace !== undefined) {
      traces?.push({ index, seed, referenceSide, durationMs, outcome, events: result.trace });
    }
  }

  const completed = durations.length;
  return {
    reportVersion: 1,
    configuration: {
      scenarioId: scenario.id,
      description: scenario.description,
      versions: scenario.input.versions,
      maxDurationMs: scenario.input.maxDurationMs,
      baseSeed,
      seedDerivation,
      runs,
      trace,
    },
    hypotheses: scenario.hypotheses,
    outcomes: {
      completed,
      failed: technicalFailures.length,
      wins: wins.length,
      losses: losses.length,
      draws,
      timeoutDraws,
      mutualEliminationDraws: draws - timeoutDraws,
      winRate: completed > 0 ? wins.length / completed : null,
      lossRate: completed > 0 ? losses.length / completed : null,
      drawRate: completed > 0 ? draws / completed : null,
      expectedScore: summarizeScore(wins.length, draws, completed),
    },
    duration: summarizeDurations(durations, totalDurationMs),
    timeToKill: {
      reference: summarizeDurations(wins, totalWinMs),
      opponent: summarizeDurations(losses, totalLossMs),
    },
    teams: {
      reference: summarizeTeam(reference, completed, totalDurationMs),
      opponent: summarizeTeam(opponent, completed, totalDurationMs),
    },
    technicalFailures,
    traces,
  };
}
