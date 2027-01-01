import {
  classGearContent, classGearRules, currentContent, greenFieldsGear, starterWeapons, waveCombatRules,
  waveExpeditionRules, wavePaces, autoPotionExpeditionRules,
} from "@medieval-rpg/game-content";
import {
  advancePveActivity, experienceForLevel, type PveActivityDefinition, simulate, startPveActivity,
} from "@medieval-rpg/game-engine";
import {
  type ClassId, classIds, type PveActivityCharacter, type PveSoloInput,
} from "@medieval-rpg/game-types";
import { deriveActivitySeed, type PotionPolicy, potionStart, stackQuantity } from "./activity.js";
import { type BuildVariant, simulatedBuild } from "./builds.js";

const hourMs = 3_600_000;
/** D-288: limite de uma expedição sem novo início. */
const expeditionMaxMs = 12 * hourMs;
/** Mediana inferior; zero para lista vazia. */
const median = (values: readonly number[]) => values.toSorted((first, second) => first - second)[Math.floor((values.length - 1) / 2)] ?? 0;
/** Curva que impede a subida de nível durante a medição; a XP continua contada por abate. */
const frozenCurve = { kind: "quadratic", coefficient: 1_000_000_000 } as const;
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

/** O executor atual de Campos Verdes e os três ritmos de ondas. */
export const waveReportVariants: readonly { readonly id: string; readonly definition: PveActivityDefinition }[] = [
  {
    id: "current",
    definition: { rules: autoPotionExpeditionRules, location: greenFieldsGear, combatRules: classGearRules, content: classGearContent },
  },
  ...wavePaces.map((pace) => ({
    id: pace,
    definition: { rules: waveExpeditionRules[pace], location: greenFieldsGear, combatRules: waveCombatRules, content: classGearContent },
  })),
];

export function frozenLevel(definition: PveActivityDefinition): PveActivityDefinition {
  return { ...definition, rules: { ...definition.rules, experienceCurve: frozenCurve } };
}

/** Recruta como a API o cria: nível 1, arma inicial, sem pontos gastos, equipamento ou habilidades. */
export function recruitCharacter(classId: ClassId): PveActivityCharacter {
  return {
    id: classId, classId, level: 1, experience: 0n, weaponId: starterWeapons[classId],
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 }, modifiers: [],
    skillLoadout: { actions: [], passives: [] }, resources: null,
  };
}

/** Perfil `equipped` de D-344: pontos gastos e o melhor equipamento do nível. */
export function equippedCharacter(
  classId: ClassId, level: number, definition: PveActivityDefinition, variant: BuildVariant = 1,
): PveActivityCharacter {
  const { weaponId, allocated, modifiers, skillLoadout } = simulatedBuild(
    classId, level, { profile: "equipped", variant, inventory: currentContent.inventory }, definition.content,
  );
  return {
    id: classId, classId, level, weaponId, allocated, modifiers, skillLoadout, resources: null,
    experience: experienceForLevel(level, frozenCurve),
  };
}

interface FieldTotals {
  maxAlive: number;
  aliveMs: number;
  combatMs: number;
}

/** Reproduz um trecho com trace e acumula os inimigos em campo ao longo do tempo. */
function measureField(input: PveSoloInput, definition: PveActivityDefinition, durationMs: number, totals: FieldTotals) {
  const result = simulate(input, definition.combatRules, definition.content, { trace: true });
  if (result.status !== "completed" || result.durationMs !== durationMs) throw new Error("Trecho divergente da atividade.");
  const enemies = new Set(input.enemies.map(({ id }) => id));
  let alive = 0;
  let atMs = 0;
  for (const event of result.trace ?? []) {
    const change = event.kind === "presence" && event.change === "spawn" ? 1
      : event.kind === "knockout" && enemies.has(event.combatantId) ? -1 : 0;
    if (change === 0) continue;
    totals.aliveMs += alive * (event.atMs - atMs);
    atMs = event.atMs;
    alive += change;
    totals.maxAlive = Math.max(totals.maxAlive, alive);
  }
  totals.aliveMs += alive * (durationMs - atMs);
  totals.combatMs += durationMs;
}

export interface CellOptions {
  readonly definition: PveActivityDefinition;
  readonly classId: ClassId;
  readonly level: number;
  readonly hours: number;
  readonly baseSeed: string;
  readonly potions: PotionPolicy;
  /** Reproduz cada trecho para medir os inimigos em campo. */
  readonly field?: boolean;
  /** Quarta ativa e par de passivas; ausente vale 1. */
  readonly variant?: BuildVariant;
}

/**
 * Método de D-344 e D-345: perfil `equipped` em nível fixo, reinício imediato a cada fim, até completar as horas.
 * A última expedição, cortada pelo total de horas, conta nas taxas e fica fora das médias por expedição.
 */
export function measureWaveCell({ definition, classId, level, hours, baseSeed, potions, field = true, variant = 1 }: CellOptions) {
  const frozen = frozenLevel(definition);
  const character = equippedCharacter(classId, level, frozen, variant);
  const reservation = potionStart(frozen, potions);
  const potionId = frozen.rules.potion.itemId;
  const totalMs = hours * hourMs;
  const totals = {
    kills: 0, gold: 0n, experience: 0n, items: 0n, equipment: 0, potionsUsed: 0n, potionsDropped: 0n, deaths: 0, suppliesEnds: 0,
    encounters: 0,
  };
  const killsByExpedition: number[] = [];
  const complete = { expeditions: 0, kills: 0, ms: 0 };
  const onField: FieldTotals = { maxAlive: 0, aliveMs: 0, combatMs: 0 };
  let elapsedMs = 0;
  let sessions = 0;
  let resources: PveActivityCharacter["resources"] = null;
  while (elapsedMs < totalMs) {
    const capMs = Math.min(expeditionMaxMs, totalMs - elapsedMs);
    const seed = deriveActivitySeed(baseSeed, `${frozen.location.id}:waves`, `${classId}:${level}:${sessions}`);
    const start = startPveActivity({ character: { ...character, resources }, seed, ...reservation }, frozen);
    const batch = advancePveActivity(start, frozen, {
      untilMs: capMs, closing: true, reserved: reservation.reserved, collectEncounters: true,
    });
    const durationMs = batch.endedAtMs ?? capMs;
    elapsedMs += durationMs;
    sessions += 1;
    totals.kills += batch.totals.victories;
    totals.gold += batch.gold;
    totals.experience += batch.experience;
    totals.potionsUsed += stackQuantity(batch.consumed, potionId);
    totals.potionsDropped += stackQuantity(batch.loot, potionId);
    totals.items += batch.loot.reduce((sum, { quantity }) => sum + quantity, BigInt(batch.equipmentGrants.length));
    totals.equipment += batch.equipmentGrants.length;
    totals.deaths += batch.endReason === "death" ? 1 : 0;
    totals.suppliesEnds += batch.endReason === "supplies" ? 1 : 0;
    totals.encounters += batch.encounters?.length ?? 0;
    if (batch.endReason !== undefined || capMs === expeditionMaxMs) {
      complete.expeditions += 1;
      complete.kills += batch.totals.victories;
      complete.ms += durationMs;
      killsByExpedition.push(batch.totals.victories);
    }
    if (field) {
      for (const encounter of batch.encounters ?? []) {
        if (encounter.input !== undefined) measureField(encounter.input, frozen, encounter.durationMs, onField);
      }
    }
    resources = batch.resources;
  }
  const elapsedHours = elapsedMs / hourMs;
  const trechos = frozen.rules.waves !== undefined;
  return {
    classId, level, hours: round(elapsedHours), sessions, completedExpeditions: complete.expeditions,
    deaths: totals.deaths, suppliesEnds: totals.suppliesEnds, encounters: totals.encounters, kills: totals.kills,
    killsPerExpedition: complete.expeditions === 0 ? null : round(complete.kills / complete.expeditions, 1),
    medianKillsPerExpedition: complete.expeditions === 0 ? null : median(killsByExpedition),
    minutesPerExpedition: complete.expeditions === 0 ? null : round(complete.ms / complete.expeditions / 60_000),
    killsPerHour: round(totals.kills / elapsedHours, 1),
    experiencePerHour: round(Number(totals.experience) / elapsedHours, 1),
    goldPerHour: round(Number(totals.gold) / elapsedHours, 1),
    potionsUsedPerHour: round(Number(totals.potionsUsed) / elapsedHours, 1),
    potionsDroppedPerHour: round(Number(totals.potionsDropped) / elapsedHours, 1),
    itemsPerHour: round(Number(totals.items) / elapsedHours, 1),
    equipmentPerHour: round(totals.equipment / elapsedHours, 2),
    // No executor atual há sempre um inimigo por combate.
    maxEnemiesOnField: trechos ? onField.maxAlive : 1,
    meanEnemiesOnField: trechos ? (onField.combatMs === 0 ? null : round(onField.aliveMs / onField.combatMs)) : 1,
  };
}

/** Primeira expedição do recruta (D-345): uma por semente, com 5 poções, até morrer, faltar poção ou 12 h. */
export function measureRecruits(
  definition: PveActivityDefinition, classId: ClassId, runs: number, baseSeed: string, potions: PotionPolicy,
) {
  const reservation = potionStart(definition, potions);
  const kills: number[] = [];
  const durations: number[] = [];
  let deaths = 0;
  for (let run = 0; run < runs; run += 1) {
    const seed = deriveActivitySeed(baseSeed, `${definition.location.id}:recruit`, `${classId}:${run}`);
    const start = startPveActivity({ character: recruitCharacter(classId), seed, ...reservation }, definition);
    const batch = advancePveActivity(start, definition, { untilMs: expeditionMaxMs, closing: true, reserved: reservation.reserved });
    const total = batch.totals.victories;
    kills.push(total);
    durations.push(batch.endedAtMs ?? expeditionMaxMs);
    deaths += batch.endReason === "death" ? 1 : 0;
  }
  return {
    classId, runs,
    atLeastFiveKills: round(kills.filter((value) => value >= 5).length / runs, 3),
    medianKills: median(kills),
    minKills: Math.min(...kills),
    medianMinutes: round(median(durations) / 60_000),
    deathRate: round(deaths / runs, 3),
  };
}

export interface WaveReportOptions {
  readonly baseSeed: string;
  readonly hours: number;
  readonly levels: readonly number[];
  readonly recruitRuns: number;
  readonly classes?: readonly ClassId[];
}

/** Compara o executor atual de Campos Verdes com os três ritmos ("O que medir", `docs/combate-em-ondas.md`). */
export function simulateWaveReport({ baseSeed, hours, levels, recruitRuns, classes = classIds }: WaveReportOptions) {
  const rows = waveReportVariants.flatMap(({ id, definition }) => levels.flatMap((level) => classes.map((classId) => ({
    variant: id, ...measureWaveCell({ definition, classId, level, hours, baseSeed, potions: { reserve: 10n } }),
  }))));
  const ratios = waveReportVariants.flatMap(({ id }) => levels.map((level) => {
    const cells = rows.filter((row) => row.variant === id && row.level === level);
    const ratio = (pick: (row: (typeof rows)[number]) => number) =>
      round(Math.max(...cells.map(pick)) / Math.min(...cells.map(pick)));
    return { variant: id, level, goldRatio: ratio((row) => row.goldPerHour), experienceRatio: ratio((row) => row.experiencePerHour) };
  }));
  const recruits = waveReportVariants.flatMap(({ id, definition }) => classes.map((classId) => ({
    variant: id, ...measureRecruits(definition, classId, recruitRuns, baseSeed, { reserve: 5n }),
  })));
  return {
    configuration: {
      kind: "waves", baseSeed, hours, levels, classes, recruitRuns,
      potions: { equipped: 10, recruit: 5 },
      variants: waveReportVariants.map(({ id, definition: { rules, location, combatRules } }) => ({
        id, location: location.id, activityVersion: rules.version, versions: combatRules.versions, waves: rules.waves ?? null,
      })),
    },
    rows, ratios, recruits,
  };
}
