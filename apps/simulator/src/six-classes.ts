import { rebalancedArenaTraining } from "@medieval-rpg/game-content";
import {
  advancePveActivity, calculateCharacterStats, createPvpTrioInput, type PveActivityDefinition, simulate, simulatePvpMatch,
  startPveActivity,
} from "@medieval-rpg/game-engine";
import {
  type ClassId, type CombatantMetrics, type CombatPosition, type CombatResources, classIds, type PveSoloInput,
  type PvpMatchDefinition, type PvpTeam,
} from "@medieval-rpg/game-types";
import { deriveActivitySeed, soloExpedition, trioCompositions } from "./activity.js";
import { type BuildOptions, simulatedBuild } from "./builds.js";
import { summarizeDurations, summarizeScore } from "./experiment.js";

const hourMs = 3_600_000;
const positions = ["front", "middle", "rear"] as const satisfies readonly CombatPosition[];
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const mean = (values: readonly number[]) => (values.length === 0 ? 0 : values.reduce((sum, value) => sum + value, 0) / values.length);

/** Referências experimentais da seção 8 do plano: investigar acima destes limites. */
export const investigationThresholds = Object.freeze({
  soloSpreadBps: 2_000,
  compositionWinRateBps: 6_500,
  drawRateBps: 500,
  controlShareBps: 2_500,
  pvpMedianMs: { min: 30_000, max: 90_000 },
  commonEncounterMs: { min: 5_000, max: 20_000 },
});

// Progressão solo

export interface SoloCareerOptions extends BuildOptions {
  readonly baseSeed: string;
  readonly hours: number;
  /** Duração de cada expedição antes do reinício manual com a build do nível atual. */
  readonly sessionMinutes: number;
  readonly milestones?: readonly number[];
  /** Encontros isolados por monstro em cada nível de `encounterLevels`; zero omite a amostra. */
  readonly encounterRuns?: number;
  readonly encounterLevels?: readonly number[];
  /** Expedição solo simulada; o padrão é Campos Verdes da Alpha (`soloExpedition`). */
  readonly definition?: PveActivityDefinition;
}

/**
 * Trajetória de um personagem desde o nível 1 em expedições solo consecutivas de Campos Verdes.
 * Cada sessão recomeça com XP, HP e MP da anterior e com a build planejada do nível atual. Uma
 * morte encerra a sessão, e a seguinte começa no mesmo instante, com a recuperação do motor.
 */
export function simulateSoloCareer(classId: ClassId, options: SoloCareerOptions) {
  const { definition = soloExpedition } = options;
  const totalMs = options.hours * hourMs;
  const sessionMs = options.sessionMinutes * 60_000;
  const milestones = options.milestones ?? [4, 7, 10];
  const reached = new Map<number, number>();
  let level = 1;
  let experience = 0n;
  let resources: CombatResources | null = null;
  let elapsedMs = 0;
  let sessions = 0;
  const totals = { victories: 0, defeats: 0, draws: 0, deaths: 0, gold: 0n, experience: 0n, items: 0n };
  while (elapsedMs < totalMs) {
    const untilMs = Math.min(sessionMs, totalMs - elapsedMs);
    const build = simulatedBuild(classId, level, options, definition.content);
    const seed = deriveActivitySeed(options.baseSeed, `${definition.location.id}:career`,
      `${classId}:${options.profile}:${options.variant}:${sessions}`);
    const character = {
      id: classId, classId, level, experience, weaponId: build.weaponId, allocated: build.allocated,
      modifiers: build.modifiers, skillLoadout: build.skillLoadout, resources,
    };
    const batch = advancePveActivity(startPveActivity({ character, seed, reserved: [] }, definition), definition,
      { untilMs, closing: true, reserved: [] });
    elapsedMs += batch.endedAtMs ?? untilMs;
    sessions += 1;
    totals.victories += batch.totals.victories;
    totals.defeats += batch.totals.defeats;
    totals.draws += batch.totals.draws;
    totals.deaths += batch.endReason === "death" ? 1 : 0;
    totals.gold += batch.gold;
    totals.experience += batch.experience;
    totals.items += batch.loot.reduce((sum, { quantity }) => sum + quantity, BigInt(batch.equipmentGrants.length));
    experience += batch.experience;
    level = batch.level;
    resources = batch.resources;
    for (const milestone of milestones) {
      if (level >= milestone && !reached.has(milestone)) reached.set(milestone, elapsedMs);
    }
  }
  const hours = elapsedMs / hourMs;
  const encounters = totals.victories + totals.defeats + totals.draws;
  const finalBuild = simulatedBuild(classId, level, options, definition.content);
  return {
    classId, sessions, finalLevel: level,
    hoursToLevel: Object.fromEntries(milestones.map((milestone) => {
      const atMs = reached.get(milestone);
      return [String(milestone), atMs === undefined ? null : round(atMs / hourMs)];
    })),
    victories: totals.victories, defeats: totals.defeats, draws: totals.draws, deaths: totals.deaths,
    victoryRate: encounters === 0 ? null : round(totals.victories / encounters, 4),
    victoriesPerHour: round(totals.victories / hours),
    experiencePerHour: round(Number(totals.experience) / hours),
    goldPerHour: round(Number(totals.gold) / hours),
    itemsPerHour: round(Number(totals.items) / hours),
    finalBuild: {
      allocated: finalBuild.allocated,
      skills: finalBuild.learned,
      actions: finalBuild.skillLoadout.actions.map(({ skillId }) => skillId),
      passives: finalBuild.skillLoadout.passives.map(({ skillId }) => skillId),
    },
  };
}

/** Desvio relativo à média das classes, em BPS com sinal. */
function spreadBps(value: number, reference: number): number {
  return reference === 0 ? 0 : Math.round(((value - reference) / reference) * 10_000);
}

export function compareSoloCareers(options: SoloCareerOptions) {
  const { definition = soloExpedition } = options;
  const careers = classIds.map((classId) => simulateSoloCareer(classId, options));
  const meanExperience = mean(careers.map(({ experiencePerHour }) => experiencePerHour));
  const meanGold = mean(careers.map(({ goldPerHour }) => goldPerHour));
  return {
    configuration: {
      kind: "solo-career", seedDerivation: "simulator-activity-seed-v1", baseSeed: options.baseSeed,
      hours: options.hours, sessionMinutes: options.sessionMinutes, profile: options.profile, variant: options.variant,
      location: definition.location.id, activityVersion: definition.rules.version,
      versions: definition.combatRules.versions,
    },
    summary: {
      deaths: careers.reduce((sum, { deaths }) => sum + deaths, 0),
      finalLevels: Object.fromEntries(careers.map(({ classId, finalLevel }) => [classId, finalLevel])),
      meanExperiencePerHour: round(meanExperience),
      flagged: careers.filter(({ experiencePerHour, goldPerHour }) =>
        Math.abs(spreadBps(experiencePerHour, meanExperience)) > investigationThresholds.soloSpreadBps ||
        Math.abs(spreadBps(goldPerHour, meanGold)) > investigationThresholds.soloSpreadBps).map(({ classId }) => classId),
    },
    careers: careers.map((career) => ({
      ...career,
      experienceSpreadBps: spreadBps(career.experiencePerHour, meanExperience),
      goldSpreadBps: spreadBps(career.goldPerHour, meanGold),
    })),
    encounters: (options.encounterRuns ?? 0) === 0 ? [] : classIds.flatMap((classId) =>
      (options.encounterLevels ?? [1, 4, 7, 10]).map((level) => ({
        classId, level,
        monsters: sampleSoloEncounters(classId, level, { ...options, runs: options.encounterRuns ?? 0 }),
      }))),
  };
}

// Encontros isolados

/**
 * Amostra encontros de Campos Verdes com HP e MP cheios, para medir duração e risco por monstro.
 * Os monstros seguem a ordem da localidade; os pesos ficam no relatório.
 */
export function sampleSoloEncounters(
  classId: ClassId, level: number,
  options: BuildOptions & { readonly baseSeed: string; readonly runs: number; readonly definition?: PveActivityDefinition },
) {
  const { content, combatRules, location, rules } = options.definition ?? soloExpedition;
  const definition = content.characters.find(({ id }) => id === classId);
  if (definition === undefined) throw new RangeError(`Classe ausente: ${classId}`);
  const build = simulatedBuild(classId, level, options, content);
  const stats = calculateCharacterStats({ definition, level, allocated: build.allocated }, combatRules,
    { permanent: build.modifiers });
  if (!("encounters" in location)) throw new RangeError("Localidade solo sem encontros.");
  return location.encounters.map(({ monsterId, weight }) => {
    const monster = content.monsters.find(({ id }) => id === monsterId);
    if (monster === undefined) throw new RangeError(`Monstro ausente: ${monsterId}`);
    const durations: number[] = [];
    let total = 0n;
    let victories = 0;
    let hpLost = 0;
    for (let index = 0; index < options.runs; index += 1) {
      const input: PveSoloInput = {
        mode: "pve-solo", versions: combatRules.versions, maxDurationMs: rules.encounterMaxMs, consumables: [],
        seed: deriveActivitySeed(options.baseSeed, `${location.id}:encounter`,
          `${classId}:${level}:${options.profile}:${options.variant}:${monsterId}:${index}`),
        players: [{
          id: classId, kind: "character", classId, level, position: "front", ...stats,
          build: { weaponId: build.weaponId, ...build.skillLoadout },
          resources: { hp: stats.secondaryStats.maxHp, mp: stats.secondaryStats.maxMp },
        }],
        enemies: [{
          id: monsterId, kind: "monster", monsterId, level: monster.level, position: "front",
          primaryStats: monster.primaryStats, secondaryStats: monster.secondaryStats, build: monster.build,
          resources: { hp: monster.secondaryStats.maxHp, mp: monster.secondaryStats.maxMp },
        }],
      };
      const result = simulate(input, combatRules, content);
      if (result.status !== "completed") throw new Error(`Falha técnica no encontro: ${result.message}`);
      durations.push(result.durationMs);
      total += BigInt(result.durationMs);
      if (result.outcome.kind === "victory" && result.outcome.winner === "players") victories += 1;
      const final = result.finalResources.find(({ combatantId }) => combatantId === classId);
      hpLost += 1 - (final?.hp ?? 0) / stats.secondaryStats.maxHp;
    }
    const duration = summarizeDurations(durations, total);
    return {
      monsterId, weightBps: weight, runs: options.runs,
      victoryRate: round(victories / options.runs, 4),
      meanHpLostShare: round(hpLost / options.runs, 4),
      p50Ms: duration.p50Ms, p95Ms: duration.p95Ms, meanMs: duration.meanMs === null ? null : Math.round(duration.meanMs),
    };
  });
}

// Matriz PvP

export interface PvpMatrixOptions extends BuildOptions {
  readonly baseSeed: string;
  readonly level: number;
  /** Partidas por par ordenado; os pares invertidos alternam os lados. */
  readonly runs: number;
}

type Composition = readonly [ClassId, ClassId, ClassId];

function team(composition: Composition, side: string, { level, ...options }: PvpMatrixOptions, definition: PvpMatchDefinition): PvpTeam {
  return composition.map((classId, index) => {
    const position = positions[index] ?? "rear";
    const build = simulatedBuild(classId, level, options, definition.content);
    return {
      id: `${side}-${position}`, classId, level, position, weaponId: build.weaponId, allocated: build.allocated,
      modifiers: build.modifiers, skillLoadout: build.skillLoadout,
    };
  }) as unknown as PvpTeam;
}

interface ClassTotals {
  appearances: number;
  damage: bigint;
  healing: bigint;
  absorbed: bigint;
  controlledMs: number;
  durationMs: number;
}

interface CompositionTotals {
  wins: number;
  draws: number;
  losses: number;
  attackerWins: number;
  attackerDraws: number;
  attackerRuns: number;
}

const emptyClassTotals = (): ClassTotals => ({ appearances: 0, damage: 0n, healing: 0n, absorbed: 0n, controlledMs: 0, durationMs: 0 });

function addMetrics(totals: ClassTotals, metrics: CombatantMetrics, durationMs: number) {
  totals.appearances += 1;
  totals.damage += BigInt(metrics.damageDealt);
  totals.healing += BigInt(metrics.healingDone ?? "0");
  totals.absorbed += BigInt(metrics.damageAbsorbed ?? "0");
  totals.controlledMs += metrics.controlledMs ?? 0;
  totals.durationMs += durationMs;
}

/**
 * Executa os 20 × 20 pares ordenados de trios sem classe repetida (D-293: trio de referência por
 * posição na ordem das classes). Cada composição joga como atacante e como defensora contra todas,
 * incluindo o espelho, com sementes independentes por par e partida.
 */
export function simulatePvpMatrix(options: PvpMatrixOptions, definition = rebalancedArenaTraining) {
  const compositions = trioCompositions();
  const keys = compositions.map((composition) => composition.join("/"));
  const entries = compositions.map((composition) => ({
    composition, key: composition.join("/"),
    attackers: team(composition, "a", options, definition), defenders: team(composition, "d", options, definition),
  }));
  const byComposition = new Map(keys.map((key) => [key, {
    wins: 0, draws: 0, losses: 0, attackerWins: 0, attackerDraws: 0, attackerRuns: 0,
  } satisfies CompositionTotals]));
  const byClass = new Map(classIds.map((classId) => [classId, emptyClassTotals()]));
  const durations: number[] = [];
  let totalDurationMs = 0n;
  let timeoutDraws = 0;
  let mutualDraws = 0;
  let controlledMs = 0;
  const cells: { attackers: string; defenders: string; attackerScore: number; p50Ms: number | null }[] = [];
  for (const { composition: attacker, key: attackerKey, attackers } of entries) {
    for (const { composition: defender, key: defenderKey, defenders } of entries) {
      const cellDurations: number[] = [];
      let cellScore = 0;
      for (let run = 0; run < options.runs; run += 1) {
        const seed = deriveActivitySeed(options.baseSeed, "pvp-matrix",
          `${options.level}:${options.profile}:${options.variant}:${attackerKey}|${defenderKey}:${run}`);
        const input = createPvpTrioInput({ attackers, defenders, seed }, definition);
        const result = simulatePvpMatch(input, definition, { measureControl: true });
        if (result.status !== "completed") throw new Error(`Falha técnica em ${attackerKey} × ${defenderKey}: ${result.message}`);
        durations.push(result.durationMs);
        cellDurations.push(result.durationMs);
        totalDurationMs += BigInt(result.durationMs);
        const winner = result.outcome.kind === "victory" ? result.outcome.winner : null;
        if (winner === null) {
          if (result.durationMs >= definition.rules.maxDurationMs) timeoutDraws += 1;
          else mutualDraws += 1;
        }
        cellScore += winner === "attackers" ? 1 : winner === null ? 0.5 : 0;
        const attackerTotals = byComposition.get(attackerKey);
        const defenderTotals = byComposition.get(defenderKey);
        if (attackerTotals === undefined || defenderTotals === undefined) throw new Error("Composição ausente.");
        attackerTotals.attackerRuns += 1;
        if (winner === "attackers") {
          attackerTotals.wins += 1;
          attackerTotals.attackerWins += 1;
          defenderTotals.losses += 1;
        } else if (winner === "defenders") {
          attackerTotals.losses += 1;
          defenderTotals.wins += 1;
        } else {
          attackerTotals.draws += 1;
          attackerTotals.attackerDraws += 1;
          defenderTotals.draws += 1;
        }
        for (const metrics of result.metrics.combatants) {
          controlledMs += metrics.controlledMs ?? 0;
          const side = metrics.combatantId.startsWith("a-") ? attacker : defender;
          const index = positions.indexOf(metrics.combatantId.slice(2) as CombatPosition);
          const classId = side[index];
          const totals = classId === undefined ? undefined : byClass.get(classId);
          if (totals !== undefined) addMetrics(totals, metrics, result.durationMs);
        }
      }
      cells.push({
        attackers: attackerKey, defenders: defenderKey, attackerScore: round(cellScore / options.runs, 4),
        p50Ms: summarizeDurations(cellDurations, 0n).p50Ms,
      });
    }
  }
  const matches = durations.length;
  const duration = summarizeDurations(durations, totalDurationMs);
  const compositionRows = keys.map((key) => {
    const totals = byComposition.get(key) as CompositionTotals;
    const played = totals.wins + totals.draws + totals.losses;
    const score = summarizeScore(totals.wins, totals.draws, played);
    return {
      composition: key, matches: played, wins: totals.wins, draws: totals.draws, losses: totals.losses,
      winRate: round(totals.wins / played, 4),
      expectedScore: round(score.value ?? 0, 4),
      attackerScore: round((totals.attackerWins + totals.attackerDraws / 2) / totals.attackerRuns, 4),
      defenderScore: round((totals.wins - totals.attackerWins + (totals.draws - totals.attackerDraws) / 2)
        / (played - totals.attackerRuns), 4),
      flagged: totals.wins * 10_000 > played * investigationThresholds.compositionWinRateBps,
    };
  });
  const groupScore = (predicate: (composition: Composition) => boolean) => {
    const rows = compositionRows.filter((_, index) => predicate(compositions[index] as Composition));
    return { compositions: rows.length, meanExpectedScore: round(mean(rows.map(({ expectedScore }) => expectedScore)), 4) };
  };
  return {
    configuration: {
      kind: "pvp-matrix", seedDerivation: "simulator-activity-seed-v1", baseSeed: options.baseSeed, level: options.level,
      runsPerOrderedPair: options.runs, profile: options.profile, variant: options.variant,
      ...(options.inventory === undefined ? {} : { inventory: options.inventory.version }),
      formation: "classes na ordem do catálogo, da frente para a retaguarda",
      rulesVersion: definition.rules.version, versions: definition.combatRules.versions,
      maxDurationMs: definition.rules.maxDurationMs,
    },
    summary: {
      matches,
      duration: { p50Ms: duration.p50Ms, p90Ms: duration.p90Ms, p95Ms: duration.p95Ms,
        meanMs: duration.meanMs === null ? null : Math.round(duration.meanMs) },
      drawRate: round((timeoutDraws + mutualDraws) / matches, 4),
      timeoutDraws, mutualEliminationDraws: mutualDraws,
      controlShare: round(controlledMs / (Number(totalDurationMs) * 6), 4),
      flagged: compositionRows.filter(({ flagged }) => flagged).map(({ composition }) => composition),
      expectedScoreRange: {
        min: Math.min(...compositionRows.map(({ expectedScore }) => expectedScore)),
        max: Math.max(...compositionRows.map(({ expectedScore }) => expectedScore)),
      },
      withoutClass: {
        warrior: groupScore((composition) => !composition.includes("warrior")),
        cleric: groupScore((composition) => !composition.includes("cleric")),
        paladin: groupScore((composition) => !composition.includes("paladin")),
      },
      withoutWarriorClericPaladin: groupScore((composition) =>
        !composition.some((classId) => classId === "warrior" || classId === "cleric" || classId === "paladin")),
    },
    classes: classIds.map((classId) => {
      const totals = byClass.get(classId) ?? emptyClassTotals();
      const seconds = totals.durationMs / 1_000;
      return {
        classId,
        meanExpectedScore: groupScore((composition) => composition.includes(classId)).meanExpectedScore,
        dps: round(Number(totals.damage) / seconds), hps: round(Number(totals.healing) / seconds),
        absorbedPerSecond: round(Number(totals.absorbed) / seconds),
        controlledShare: round(totals.controlledMs / totals.durationMs, 4),
      };
    }),
    compositions: compositionRows,
    cells,
  };
}
