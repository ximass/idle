import {
  BPS_SCALE,
  type CharacterSnapshot,
  type CombatAdvanceResult,
  type CombatContent,
  type CombatOutcome,
  type CombatResources,
  type ExperienceCurve,
  type GameRules,
  type LocationDefinition,
  type LocationEncounter,
  type MonsterSnapshot,
  PVE_ACTIVITY_SCHEMA_VERSION,
  type PveActivityBatch,
  type PveActivityCharacter,
  type PveActivityCheckpoint,
  type PveActivityPhase,
  type PveActivityRules,
  type PveActivityStack,
  type PveEncounterRecord,
  type PveSoloInput,
  type RandomState,
  type SecondaryStats,
  type StatModifier,
  classIds,
  primaryStatNames,
} from "@medieval-rpg/game-types";
import { calculateCharacterStats, validateStatModifier } from "./attributes.js";
import { advanceCombat, resumeCombat } from "./basic-combat.js";
import { decodeCheckpointInput, readCheckpointInput, readRankedSkillLoadout } from "./checkpoint-input.js";
import { readCombatCheckpoint } from "./combat-checkpoint.js";
import { chance, integer, requireValue } from "./numeric.js";
import { createRandomState, nextRandomInt, restoreRandomState } from "./random.js";
import { reconcileCombatResources } from "./resources.js";
import { IncompatibleVersionsError, validateCombatBuild } from "./validate-combat-data.js";

const maxStoredQuantity = 9_223_372_036_854_775_807n;
const enemyId = "encounter-enemy";

export interface PveActivityDefinition {
  readonly rules: PveActivityRules;
  readonly location: LocationDefinition;
  readonly combatRules: GameRules;
  readonly content: CombatContent;
}

export interface PveActivityAdvance {
  readonly untilMs: number;
  /** Encerra a atividade no corte: encontros abertos terminam sem recompensa (D-286). */
  readonly closing: boolean;
  readonly reserved: readonly PveActivityStack[];
}

// Curva de experiência

function validateCurve(curve: ExperienceCurve): bigint {
  requireValue(curve.kind === "quadratic", "experienceCurve.kind", "curva desconhecida");
  return BigInt(integer(curve.coefficient, "experienceCurve.coefficient", 1));
}

/** XP necessária para passar do nível `level` ao seguinte. */
export function experienceToNextLevel(level: number, curve: ExperienceCurve): bigint {
  const value = BigInt(integer(level, "level", 1));
  return validateCurve(curve) * value * value;
}

/** XP acumulada mínima do nível `level`; o nível 1 começa em zero. */
export function experienceForLevel(level: number, curve: ExperienceCurve): bigint {
  const value = BigInt(integer(level, "level", 1));
  // Soma dos quadrados de 1 a L−1, sempre inteira.
  return (validateCurve(curve) * (value - 1n) * value * (2n * value - 1n)) / 6n;
}

/** Maior nível cuja XP acumulada mínima não excede `experience`. */
export function levelForExperience(experience: bigint, curve: ExperienceCurve): number {
  requireValue(typeof experience === "bigint" && experience >= 0n, "experience", "esperado BigInt não negativo");
  validateCurve(curve);
  let low = 1;
  let high = 2;
  while (experienceForLevel(high, curve) <= experience) {
    low = high;
    high *= 2;
    integer(high, "level");
  }
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (experienceForLevel(middle, curve) <= experience) low = middle;
    else high = middle;
  }
  return low;
}

// Validação do conteúdo da atividade

function identifier(value: unknown, field: string): string {
  requireValue(typeof value === "string" && /^[a-z0-9][a-z0-9.:-]{0,127}$/.test(value), field, "identificador inválido");
  return value;
}

export function validatePveActivityDefinition({ rules, location, combatRules, content }: PveActivityDefinition): void {
  identifier(rules.version, "rules.version");
  validateCurve(rules.experienceCurve);
  integer(rules.searchMs, "rules.searchMs", 1);
  integer(rules.encounterMaxMs, "rules.encounterMaxMs", 1);
  integer(rules.defeatRecoveryMs, "rules.defeatRecoveryMs", 1);
  integer(rules.maxConsecutiveFailures, "rules.maxConsecutiveFailures", 1);
  requireValue(rules.termination === undefined || rules.termination === "death-or-supplies",
    "rules.termination", "regra desconhecida");
  requireValue(rules.characterSkills === undefined || rules.characterSkills === true,
    "rules.characterSkills", "regra desconhecida");
  chance(rules.rest.hpBelowBps, "rules.rest.hpBelowBps");
  chance(rules.rest.mpBelowBps, "rules.rest.mpBelowBps");
  integer(rules.rest.regenBpsPerSecond, "rules.rest.regenBpsPerSecond", 1, BPS_SCALE);
  identifier(rules.potion.itemId, "rules.potion.itemId");
  chance(rules.potion.hpBelowBps, "rules.potion.hpBelowBps");
  integer(rules.potion.healBps, "rules.potion.healBps", 1, BPS_SCALE);

  identifier(location.id, "location.id");
  requireValue(location.mode === "solo", "location.mode", "modo indisponível");
  integer(location.minimumLevel, "location.minimumLevel", 1);
  requireValue(Array.isArray(location.encounters) && location.encounters.length > 0, "location.encounters", "lista vazia");
  requireValue(content.contentVersion === combatRules.versions.contentVersion, "content.contentVersion", "versão incompatível");
  let totalWeight = 0;
  for (const [index, encounter] of location.encounters.entries()) {
    const field = `location.encounters[${index}]`;
    requireValue(content.monsters.some(({ id }) => id === encounter.monsterId), `${field}.monsterId`, "monstro ausente");
    totalWeight = integer(totalWeight + integer(encounter.weight, `${field}.weight`, 1), "location.totalWeight", 1, 2 ** 32);
    integer(encounter.experience, `${field}.experience`);
    integer(encounter.gold.min, `${field}.gold.min`);
    integer(encounter.gold.max, `${field}.gold.max`, encounter.gold.min, encounter.gold.min + 2 ** 32 - 1);
    for (const [dropIndex, drop] of encounter.drops.entries()) {
      const dropField = `${field}.drops[${dropIndex}]`;
      chance(drop.chanceBps, `${dropField}.chanceBps`);
      if (drop.kind === "stack") {
        identifier(drop.itemId, `${dropField}.itemId`);
        integer(drop.quantity, `${dropField}.quantity`, 1);
      } else {
        requireValue(drop.kind === "equipment", `${dropField}.kind`, "drop desconhecido");
        identifier(drop.definitionId, `${dropField}.definitionId`);
      }
    }
  }
  requireValue(
    new Set(location.encounters.map(({ monsterId }) => monsterId)).size === location.encounters.length,
    "location.encounters",
    "monstro repetido",
  );
}

// Personagem

interface CharacterState {
  readonly id: string;
  readonly classId: PveActivityCharacter["classId"];
  level: number;
  experience: bigint;
  readonly allocated: PveActivityCharacter["allocated"];
  readonly modifiers: readonly StatModifier[];
  readonly weaponId: string;
  readonly skillLoadout?: PveActivityCharacter["skillLoadout"];
}

function characterStats(definition: PveActivityDefinition, character: CharacterState) {
  const classDefinition = definition.content.characters.find(({ id }) => id === character.classId);
  requireValue(classDefinition !== undefined, "character.classId", "classe ausente no catálogo");
  return calculateCharacterStats(
    { definition: classDefinition, level: character.level, allocated: character.allocated },
    definition.combatRules,
    { permanent: character.modifiers },
  );
}

function belowBps(value: number, max: number, thresholdBps: number): boolean {
  return BigInt(value) * BigInt(BPS_SCALE) < BigInt(max) * BigInt(thresholdBps);
}

function fullResources(stats: SecondaryStats): CombatResources {
  return { hp: stats.maxHp, mp: stats.maxMp };
}

function interpolate(phase: Extract<PveActivityPhase, { kind: "recovering" }>, stats: SecondaryStats, atMs: number) {
  const elapsed = BigInt(Math.min(atMs, phase.untilMs) - phase.startedAtMs);
  const duration = BigInt(phase.untilMs - phase.startedAtMs);
  const value = (from: number, max: number) => (from >= max ? max : from + Number((BigInt(max - from) * elapsed) / duration));
  return { hp: value(phase.from.hp, stats.maxHp), mp: value(phase.from.mp, stats.maxMp) };
}

function restDurationMs(resources: CombatResources, stats: SecondaryStats, rateBps: number): number {
  const needed = (current: number, max: number) =>
    max <= current ? 0n : (BigInt(max - current) * BigInt(BPS_SCALE) * 1_000n + BigInt(max) * BigInt(rateBps) - 1n)
      / (BigInt(max) * BigInt(rateBps));
  // Com taxa mínima de 1 BPS/s, cada duração fica abaixo de 10⁷ ms.
  const value = Math.max(Number(needed(resources.hp, stats.maxHp)), Number(needed(resources.mp, stats.maxMp)));
  return integer(value, "restDurationMs", 1);
}

// Checkpoint

function plainObject(value: unknown, field: string): Record<string, unknown> {
  requireValue(typeof value === "object" && value !== null && !Array.isArray(value), field, "esperado objeto");
  return value as Record<string, unknown>;
}

function readResources(value: unknown, field: string): CombatResources {
  const record = plainObject(value, field);
  return { hp: integer(record.hp, `${field}.hp`), mp: integer(record.mp, `${field}.mp`) };
}

function readModifiers(value: unknown): StatModifier[] {
  requireValue(Array.isArray(value), "character.modifiers", "esperada lista");
  return value.map((entry, index) => {
    const record = plainObject(entry, `character.modifiers[${index}]`);
    const modifier = (record.kind === "flat"
      ? { kind: "flat", stat: record.stat, amount: record.amount }
      : { kind: "relative", stat: record.stat, bonusBps: record.bonusBps }) as StatModifier;
    validateStatModifier(modifier, `character.modifiers[${index}]`);
    return modifier;
  });
}

function activitySkillLoadout(
  value: unknown, character: Pick<CharacterState, "weaponId" | "classId" | "level">,
  definition: PveActivityDefinition,
) {
  if (!definition.rules.characterSkills) {
    requireValue(value === undefined, "character.skillLoadout", "versão incompatível com habilidades");
    return {};
  }
  const skillLoadout = readRankedSkillLoadout(value);
  validateCombatBuild({ weaponId: character.weaponId, ...skillLoadout }, definition.content,
    character.level, character.classId);
  return { skillLoadout };
}

function readCharacter(value: unknown, experience: bigint, definition: PveActivityDefinition): CharacterState {
  const record = plainObject(value, "character");
  const allocated = plainObject(record.allocated, "character.allocated");
  const classId = readClassId(record.classId);
  const level = integer(record.level, "character.level", 1);
  const weaponId = identifierText(record.weaponId, "character.weaponId");
  return {
    id: identifierText(record.id, "character.id"),
    classId, level,
    experience,
    allocated: Object.fromEntries(primaryStatNames.map((key) => [key, integer(allocated[key], `character.allocated.${key}`)])) as
      CharacterState["allocated"],
    modifiers: readModifiers(record.modifiers),
    weaponId,
    ...activitySkillLoadout(record.skillLoadout, { weaponId, classId, level }, definition),
  };
}

function readClassId(value: unknown): CharacterState["classId"] {
  const classId = classIds.find((id) => id === value);
  requireValue(classId !== undefined, "character.classId", "classe desconhecida");
  return classId;
}

function identifierText(value: unknown, field: string): string {
  requireValue(typeof value === "string" && value.length >= 1 && value.length <= 128, field, "texto inválido");
  return value;
}

function readPhase(value: unknown): PveActivityPhase {
  const record = plainObject(value, "phase");
  switch (record.kind) {
    case "ready":
      return { kind: "ready", atMs: integer(record.atMs, "phase.atMs") };
    case "searching":
      return { kind: "searching", untilMs: integer(record.untilMs, "phase.untilMs") };
    case "recovering": {
      requireValue(record.cause === "rest" || record.cause === "defeat", "phase.cause", "causa desconhecida");
      const startedAtMs = integer(record.startedAtMs, "phase.startedAtMs");
      return {
        kind: "recovering",
        cause: record.cause,
        startedAtMs,
        untilMs: integer(record.untilMs, "phase.untilMs", startedAtMs + 1),
        from: readResources(record.from, "phase.from"),
      };
    }
    case "fighting":
      return {
        kind: "fighting",
        startedAtMs: integer(record.startedAtMs, "phase.startedAtMs"),
        monsterId: identifierText(record.monsterId, "phase.monsterId"),
        encounterIndex: integer(record.encounterIndex, "phase.encounterIndex"),
        combat: plainObject(record.combat, "phase.combat"),
      };
    case "ended":
      return { kind: "ended", atMs: integer(record.atMs, "phase.atMs") };
    default:
      throw new RangeError("phase.kind: fase desconhecida");
  }
}

interface ActivityState {
  readonly seed: string;
  processedMs: number;
  readonly character: CharacterState;
  resources: CombatResources;
  phase: PveActivityPhase;
  nextEncounterIndex: number;
  consecutiveFailures: number;
  readonly requiresReservedPotions?: boolean;
  random: RandomState;
}

function readCheckpoint(checkpoint: unknown, definition: PveActivityDefinition): ActivityState {
  const record = plainObject(checkpoint, "checkpoint");
  if (record.schemaVersion !== PVE_ACTIVITY_SCHEMA_VERSION) {
    throw new IncompatibleVersionsError("checkpoint.schemaVersion: versão incompatível");
  }
  if (record.activityVersion !== definition.rules.version) {
    throw new IncompatibleVersionsError("checkpoint.activityVersion: versão incompatível");
  }
  requireValue(record.locationId === definition.location.id, "checkpoint.locationId", "localidade incompatível");
  const character = plainObject(record.character, "character");
  requireValue(typeof character.experience === "string" && /^(0|[1-9][0-9]{0,18})$/.test(character.experience),
    "character.experience", "esperada string decimal canônica");
  const experience = BigInt(character.experience);
  requireValue(experience <= maxStoredQuantity, "character.experience", "fora do limite");
  const requiresReservedPotions = record.requiresReservedPotions;
  requireValue(definition.rules.termination === "death-or-supplies"
    ? typeof requiresReservedPotions === "boolean" : requiresReservedPotions === undefined,
  "checkpoint.requiresReservedPotions", "política incompatível");
  return {
    seed: readSeed(record.seed),
    processedMs: integer(record.processedMs, "checkpoint.processedMs"),
    character: readCharacter(character, experience, definition),
    resources: readResources(record.resources, "resources"),
    phase: readPhase(record.phase),
    nextEncounterIndex: integer(record.nextEncounterIndex, "checkpoint.nextEncounterIndex"),
    consecutiveFailures: integer(record.consecutiveFailures, "checkpoint.consecutiveFailures"),
    ...(typeof requiresReservedPotions === "boolean" ? { requiresReservedPotions } : {}),
    random: restoreRandomState(record.random),
  };
}

function readSeed(seed: unknown): string {
  requireValue(typeof seed === "string" && seed.length >= 1 && seed.length <= 200, "seed", "esperado texto com 1 a 200 unidades");
  return seed;
}

function writeCheckpoint(state: ActivityState, definition: PveActivityDefinition): PveActivityCheckpoint {
  const { character } = state;
  return {
    schemaVersion: PVE_ACTIVITY_SCHEMA_VERSION,
    activityVersion: definition.rules.version,
    locationId: definition.location.id,
    seed: state.seed,
    processedMs: state.processedMs,
    character: {
      id: character.id,
      classId: character.classId,
      level: character.level,
      experience: character.experience.toString(),
      allocated: { ...character.allocated },
      modifiers: character.modifiers.map((modifier) => ({ ...modifier })),
      weaponId: character.weaponId,
      ...(character.skillLoadout === undefined ? {} : { skillLoadout: character.skillLoadout }),
    },
    resources: { ...state.resources },
    phase: state.phase,
    nextEncounterIndex: state.nextEncounterIndex,
    consecutiveFailures: state.consecutiveFailures,
    ...(state.requiresReservedPotions === undefined ? {} : { requiresReservedPotions: state.requiresReservedPotions }),
    random: state.random,
  };
}

// Execução

class BatchAccumulator {
  experience = 0n;
  gold = 0n;
  readonly loot = new Map<string, bigint>();
  readonly equipmentGrants: string[] = [];
  potionsUsed = 0n;
  endedAtMs: number | null = null;
  endReason: PveActivityBatch["endReason"];
  readonly totals = { victories: 0, defeats: 0, draws: 0, interrupted: 0 };
  lastEncounter: PveEncounterRecord | null = null;
}

function draw(state: ActivityState, upperExclusive: number): number {
  const result = nextRandomInt(state.random, upperExclusive);
  state.random = result.state;
  return result.value;
}

function pickEncounter(state: ActivityState, location: LocationDefinition): LocationEncounter {
  const total = location.encounters.reduce((sum, { weight }) => sum + weight, 0);
  let roll = draw(state, total);
  for (const encounter of location.encounters) {
    if (roll < encounter.weight) return encounter;
    roll -= encounter.weight;
  }
  throw new RangeError("location.encounters: sorteio fora dos pesos");
}

function encounterInput(state: ActivityState, definition: PveActivityDefinition, monsterId: string, index: number): PveSoloInput {
  const monster = definition.content.monsters.find(({ id }) => id === monsterId);
  requireValue(monster !== undefined, "phase.monsterId", "monstro ausente");
  const stats = characterStats(definition, state.character);
  const player: CharacterSnapshot = {
    kind: "character",
    id: state.character.id,
    classId: state.character.classId,
    level: state.character.level,
    position: "front",
    primaryStats: stats.primaryStats,
    secondaryStats: stats.secondaryStats,
    resources: reconcileCombatResources(state.resources, stats.secondaryStats),
    build: { weaponId: state.character.weaponId, ...(state.character.skillLoadout ?? { actions: [], passives: [] }) },
  };
  const enemy: MonsterSnapshot = {
    kind: "monster",
    id: enemyId,
    monsterId: monster.id,
    level: monster.level,
    position: "front",
    primaryStats: monster.primaryStats,
    secondaryStats: monster.secondaryStats,
    resources: { hp: monster.secondaryStats.maxHp, mp: monster.secondaryStats.maxMp },
    build: monster.build,
  };
  return {
    mode: "pve-solo",
    versions: definition.combatRules.versions,
    seed: `${state.seed}:${index}`,
    maxDurationMs: definition.rules.encounterMaxMs,
    players: [player],
    enemies: [enemy],
    consumables: [],
  };
}

function encounterOutcome(outcome: CombatOutcome): PveEncounterRecord["outcome"] {
  if (outcome.kind === "draw") return "draw";
  return outcome.winner === "players" ? "victory" : "defeat";
}

/** Recupera a entrada inicial de um combate em andamento a partir do checkpoint de combate já gravado. */
function savedEncounterInput(combat: unknown): PveSoloInput {
  const input = decodeCheckpointInput(readCheckpointInput(readCombatCheckpoint(combat).initialInput));
  requireValue(input.mode === "pve-solo", "phase.combat", "modo de combate incompatível");
  return input;
}

function combatResult(result: CombatAdvanceResult) {
  if (result.status === "technical-failure") throw new RangeError(`combat: ${result.reason}: ${result.message}`);
  return result;
}

function characterResources(state: ActivityState, combatants: readonly (CombatResources & { combatantId: string })[]) {
  const entry = combatants.find(({ combatantId }) => combatantId === state.character.id);
  requireValue(entry !== undefined, "combat", "personagem ausente do combate");
  return { hp: entry.hp, mp: entry.mp };
}

function grantVictory(state: ActivityState, encounter: LocationEncounter, definition: PveActivityDefinition, batch: BatchAccumulator) {
  batch.totals.victories += 1;
  state.consecutiveFailures = 0;
  const experience = BigInt(encounter.experience);
  requireValue(state.character.experience + experience <= maxStoredQuantity, "character.experience", "limite excedido");
  state.character.experience += experience;
  batch.experience += experience;
  batch.gold += BigInt(encounter.gold.min + draw(state, encounter.gold.max - encounter.gold.min + 1));
  for (const drop of encounter.drops) {
    if (draw(state, BPS_SCALE) >= drop.chanceBps) continue;
    if (drop.kind === "stack") {
      batch.loot.set(drop.itemId, (batch.loot.get(drop.itemId) ?? 0n) + BigInt(drop.quantity));
    } else {
      batch.equipmentGrants.push(drop.definitionId);
    }
  }
  const level = levelForExperience(state.character.experience, definition.rules.experienceCurve);
  if (level > state.character.level) {
    // O novo nível vale a partir do próximo encontro; HP e MP atuais só são limitados ao novo máximo.
    state.character.level = level;
    state.resources = reconcileCombatResources(state.resources, characterStats(definition, state.character).secondaryStats);
  }
}

function prepareNextEncounter(state: ActivityState, definition: PveActivityDefinition, atMs: number, potions: { available: bigint }, batch: BatchAccumulator) {
  const { rules } = definition;
  const stats = characterStats(definition, state.character).secondaryStats;
  let resources = reconcileCombatResources(state.resources, stats);
  if (resources.hp === 0) {
    state.resources = resources;
    state.phase = { kind: "recovering", cause: "defeat", startedAtMs: atMs, untilMs: atMs + rules.defeatRecoveryMs, from: resources };
    return;
  }
  if (belowBps(resources.hp, stats.maxHp, rules.potion.hpBelowBps)) {
    if (potions.available > 0n) {
      potions.available -= 1n;
      batch.potionsUsed += 1n;
      const healed = Math.max(1, Number((BigInt(stats.maxHp) * BigInt(rules.potion.healBps)) / BigInt(BPS_SCALE)));
      resources = { hp: Math.min(stats.maxHp, resources.hp + healed), mp: resources.mp };
    } else if (state.requiresReservedPotions) {
      state.resources = resources;
      state.phase = { kind: "ended", atMs };
      batch.endedAtMs = atMs;
      batch.endReason = "supplies";
      return;
    }
  }
  state.resources = resources;
  if (belowBps(resources.hp, stats.maxHp, rules.rest.hpBelowBps) || belowBps(resources.mp, stats.maxMp, rules.rest.mpBelowBps)) {
    const untilMs = atMs + restDurationMs(resources, stats, rules.rest.regenBpsPerSecond);
    state.phase = { kind: "recovering", cause: "rest", startedAtMs: atMs, untilMs, from: resources };
    return;
  }
  state.phase = { kind: "searching", untilMs: atMs + rules.searchMs };
}

function runUntil(state: ActivityState, definition: PveActivityDefinition, input: PveActivityAdvance, potions: { available: bigint }, batch: BatchAccumulator) {
  const { untilMs } = input;
  const combatOptions = { deferTimeoutAtCutoff: definition.rules.termination === "death-or-supplies" };
  for (;;) {
    const phase = state.phase;
    if (phase.kind === "ended") return;
    if (phase.kind === "ready") {
      if (phase.atMs >= untilMs) return;
      prepareNextEncounter(state, definition, phase.atMs, potions, batch);
      continue;
    }
    if (phase.kind === "searching") {
      if (phase.untilMs >= untilMs) return;
      const encounter = pickEncounter(state, definition.location);
      const encounterIndex = state.nextEncounterIndex;
      state.nextEncounterIndex += 1;
      const combatInput = encounterInput(state, definition, encounter.monsterId, encounterIndex);
      const result = combatResult(advanceCombat(combatInput, definition.combatRules, definition.content, untilMs - phase.untilMs, combatOptions));
      settleCombat(state, definition, input, potions, batch, { startedAtMs: phase.untilMs, monsterId: encounter.monsterId, encounterIndex }, combatInput, result);
      if (state.phase.kind === "fighting") return;
      continue;
    }
    if (phase.kind === "recovering") {
      if (phase.untilMs >= untilMs) {
        state.resources = interpolate(phase, characterStats(definition, state.character).secondaryStats, untilMs);
        return;
      }
      state.resources = fullResources(characterStats(definition, state.character).secondaryStats);
      state.phase = { kind: "searching", untilMs: phase.untilMs + definition.rules.searchMs };
      continue;
    }
    const result = combatResult(resumeCombat(phase.combat, definition.combatRules, definition.content, untilMs - phase.startedAtMs, combatOptions));
    settleCombat(state, definition, input, potions, batch, phase, savedEncounterInput(phase.combat), result);
    if (state.phase.kind === "fighting") return;
  }
}

function settleCombat(
  state: ActivityState,
  definition: PveActivityDefinition,
  { closing, untilMs }: PveActivityAdvance,
  potions: { available: bigint },
  batch: BatchAccumulator,
  fight: { startedAtMs: number; monsterId: string; encounterIndex: number },
  combatInput: PveSoloInput,
  result: Exclude<CombatAdvanceResult, { status: "technical-failure" }>,
) {
  if (result.status === "in-progress") {
    state.resources = characterResources(state, result.checkpoint.combatants);
    if (closing) {
      batch.totals.interrupted += 1;
      state.phase = { kind: "ended", atMs: untilMs };
      return;
    }
    state.phase = { kind: "fighting", ...fight, combat: result.checkpoint };
    return;
  }
  const endedAtMs = fight.startedAtMs + result.durationMs;
  const expedition = definition.rules.termination === "death-or-supplies";
  batch.lastEncounter = {
    encounterIndex: fight.encounterIndex, monsterId: fight.monsterId, startedAtMs: fight.startedAtMs, durationMs: result.durationMs,
    outcome: encounterOutcome(result.outcome), input: combatInput,
  };
  state.resources = characterResources(state, result.finalResources);
  const encounter = definition.location.encounters.find(({ monsterId }) => monsterId === fight.monsterId);
  requireValue(encounter !== undefined, "phase.monsterId", "encontro ausente na localidade");
  if (result.outcome.kind === "victory" && result.outcome.winner === "players") {
    grantVictory(state, encounter, definition, batch);
  } else {
    if (result.outcome.kind === "draw") batch.totals.draws += 1;
    else batch.totals.defeats += 1;
    if (!expedition) state.consecutiveFailures += 1;
    if (state.consecutiveFailures >= definition.rules.maxConsecutiveFailures) {
      state.phase = { kind: "ended", atMs: endedAtMs };
      batch.endedAtMs = endedAtMs;
      return;
    }
  }
  if (expedition && state.resources.hp === 0) {
    state.phase = { kind: "ended", atMs: endedAtMs };
    batch.endedAtMs = endedAtMs;
    batch.endReason = "death";
    return;
  }
  prepareNextEncounter(state, definition, endedAtMs, potions, batch);
}

function reservedPotions(reserved: readonly PveActivityStack[], itemId: string): bigint {
  let total = 0n;
  for (const [index, { itemId: id, quantity }] of reserved.entries()) {
    requireValue(typeof quantity === "bigint" && quantity >= 0n && quantity <= maxStoredQuantity, `reserved[${index}].quantity`, "quantidade inválida");
    if (id === itemId) total += quantity;
  }
  return total;
}

/** Cria o checkpoint inicial e avalia a recuperação antes do primeiro encontro. */
export function startPveActivity(
  input: { readonly character: PveActivityCharacter; readonly seed: string; readonly reserved: readonly PveActivityStack[] },
  definition: PveActivityDefinition,
): PveActivityCheckpoint {
  validatePveActivityDefinition(definition);
  const { character } = input;
  requireValue(character.experience >= 0n && character.experience <= maxStoredQuantity, "character.experience", "fora do limite");
  const level = Math.max(integer(character.level, "character.level", 1), levelForExperience(character.experience, definition.rules.experienceCurve));
  const weaponId = identifierText(character.weaponId, "character.weaponId");
  const characterState: CharacterState = {
    id: identifierText(character.id, "character.id"),
    classId: character.classId,
    level,
    experience: character.experience,
    allocated: { ...character.allocated },
    modifiers: readModifiers(character.modifiers),
    weaponId,
    ...activitySkillLoadout(character.skillLoadout, { weaponId, classId: character.classId, level }, definition),
  };
  requireValue(characterState.level >= definition.location.minimumLevel, "character.level", "nível abaixo do mínimo da localidade");
  const stats = characterStats(definition, characterState).secondaryStats;
  const seed = readSeed(input.seed);
  const potions = reservedPotions(input.reserved, definition.rules.potion.itemId);
  const state: ActivityState = {
    seed,
    processedMs: 0,
    character: characterState,
    resources: character.resources === null ? fullResources(stats) : reconcileCombatResources(readResources(character.resources, "character.resources"), stats),
    phase: { kind: "ready", atMs: 0 },
    nextEncounterIndex: 0,
    consecutiveFailures: 0,
    ...(definition.rules.termination === "death-or-supplies" ? { requiresReservedPotions: potions > 0n } : {}),
    random: createRandomState(seed, "pve-activity", definition.location.id),
  };
  return writeCheckpoint(state, definition);
}

/** Processa os eventos em [processedMs, untilMs). Não altera o checkpoint recebido. */
export function advancePveActivity(
  checkpoint: unknown,
  definition: PveActivityDefinition,
  input: PveActivityAdvance,
): PveActivityBatch {
  validatePveActivityDefinition(definition);
  const state = readCheckpoint(checkpoint, definition);
  integer(input.untilMs, "untilMs", state.processedMs);
  requireValue(input.closing || input.untilMs > state.processedMs, "untilMs", "intervalo vazio sem encerramento");
  const potions = { available: reservedPotions(input.reserved, definition.rules.potion.itemId) };
  const batch = new BatchAccumulator();
  runUntil(state, definition, input, potions, batch);
  if (input.closing && state.phase.kind !== "ended") {
    state.phase = { kind: "ended", atMs: input.untilMs };
  }
  state.processedMs = batch.endedAtMs ?? input.untilMs;
  return {
    checkpoint: writeCheckpoint(state, definition),
    resources: { ...state.resources },
    level: state.character.level,
    experience: batch.experience,
    gold: batch.gold,
    loot: Array.from(batch.loot, ([itemId, quantity]) => ({ itemId, quantity })).toSorted((a, b) => (a.itemId < b.itemId ? -1 : 1)),
    equipmentGrants: [...batch.equipmentGrants],
    consumed: batch.potionsUsed === 0n ? [] : [{ itemId: definition.rules.potion.itemId, quantity: batch.potionsUsed }],
    endedAtMs: batch.endedAtMs,
    ...(batch.endReason === undefined ? {} : { endReason: batch.endReason }),
    totals: { ...batch.totals },
    lastEncounter: batch.lastEncounter,
  };
}
