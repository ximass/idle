import {
  BPS_SCALE,
  type CharacterSnapshot,
  type CombatAdvanceResult,
  type CombatContent,
  type SoloEncounterContinuity,
  type CombatOutcome,
  type CombatPosition,
  type CombatResources,
  type DungeonDefinition,
  type DungeonRoom,
  type DungeonStage,
  type ActivityDrop,
  type EquipmentDrop,
  type EquipmentRarity,
  equipmentRarities,
  type RarityWeights,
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
  type PveDungeonRunWitness,
  type PveSoloInput,
  type PveTrioInput,
  type PveParty,
  type PvePartyBatch,
  type PvePartyCharacter,
  type PvePartyCheckpoint,
  type PvePartyRecovery,
  type RandomState,
  type SecondaryStats,
  type WaveActivityRules,
  type StatModifier,
  classIds,
  primaryStatNames,
} from "@medieval-rpg/game-types";
import { calculateCharacterStats, validateStatModifier } from "./attributes.js";
import { advanceCombat, resumeCombat } from "./basic-combat.js";
import { decodeCheckpointInput, readCheckpointInput, readSoloEncounterContinuity, readRankedSkillLoadout } from "./checkpoint-input.js";
import { readCombatCheckpoint } from "./combat-checkpoint.js";
import { needsPotion } from "./combat-potions.js";
import { waveEngineVersion } from "./combat-versions.js";
import { chance, integer, requireValue } from "./numeric.js";
import { createRandomState, nextRandomInt, restoreRandomState } from "./random.js";
import { reconcileCombatResources } from "./resources.js";
import { IncompatibleVersionsError, validateCombatBuild } from "./validate-combat-data.js";

const maxStoredQuantity = 9_223_372_036_854_775_807n;
const enemyId = "encounter-enemy";
/** Os IDs do trecho têm dois dígitos para que a ordem textual siga a ordem das ondas. */
const maxTrechoEnemies = 99;
const positions = ["front", "middle", "rear"] as const;
type EncounterInput = PveSoloInput | PveTrioInput;
type Phase = PveActivityPhase | Extract<PvePartyCheckpoint["phase"], { kind: "party-recovering" }>;
type ActivityLocation = LocationDefinition | DungeonDefinition;

export interface PveActivityDefinition {
  readonly rules: PveActivityRules;
  readonly location: ActivityLocation;
  readonly combatRules: GameRules;
  readonly content: CombatContent;
}

export interface PveActivityAdvance {
  readonly untilMs: number;
  /** Encerra a atividade no corte: encontros abertos terminam sem recompensa (D-286). */
  readonly closing: boolean;
  readonly reserved: readonly PveActivityStack[];
  readonly collectEncounters?: boolean;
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

function isParty(location: ActivityLocation): boolean {
  return location.mode !== "solo";
}

/** Etapas da run em ordem, com o chefe por último. */
function dungeonStages(location: DungeonDefinition): readonly DungeonStage[] {
  return [...location.stages, location.boss];
}

function validateRewards(
  rewards: { readonly gold: { readonly min: number; readonly max: number }; readonly drops: readonly ActivityDrop[] }, field: string,
) {
  integer(rewards.gold.min, `${field}.gold.min`);
  integer(rewards.gold.max, `${field}.gold.max`, rewards.gold.min, rewards.gold.min + 2 ** 32 - 1);
  for (const [dropIndex, drop] of rewards.drops.entries()) {
    const dropField = `${field}.drops[${dropIndex}]`;
    chance(drop.chanceBps, `${dropField}.chanceBps`);
    if (drop.kind === "stack") {
      identifier(drop.itemId, `${dropField}.itemId`);
      integer(drop.quantity, `${dropField}.quantity`, 1);
    } else {
      requireValue(drop.kind === "equipment", `${dropField}.kind`, "drop desconhecido");
      identifier(drop.definitionId, `${dropField}.definitionId`);
      if (drop.rarityWeights !== undefined) {
        requireValue(drop.rarityWeights.length === equipmentRarities.length, `${dropField}.rarityWeights`, "uma chance por raridade");
        for (const [index, weight] of drop.rarityWeights.entries()) chance(weight, `${dropField}.rarityWeights[${index}]`);
        requireValue(drop.rarityWeights.reduce((sum, weight) => sum + weight, 0) === BPS_SCALE, `${dropField}.rarityWeights`, "soma diferente de 10.000");
      }
    }
  }
}

/** A composição é fixa: o combate nasce inteiro da definição, sem consumir o gerador da atividade. */
function validateRoom(
  stage: DungeonStage, room: DungeonRoom, field: string, boss: boolean, { rules, combatRules, content }: PveActivityDefinition,
) {
  requireValue(combatRules.versions.engineVersion === waveEngineVersion, `${field}.room`, "versão do motor sem ondas");
  requireValue(Array.isArray(room.waves) && room.waves.length > 0, `${field}.room.waves`, "lista vazia");
  let total = 0;
  let largest = 1;
  for (const [index, wave] of room.waves.entries()) {
    const waveField = `${field}.room.waves[${index}]`;
    requireValue(Array.isArray(wave) && wave.length > 0, waveField, "onda vazia");
    total += wave.length;
    largest = Math.max(largest, wave.length);
    for (const { monsterId, position } of wave) {
      requireValue(content.monsters.some(({ id }) => id === monsterId), `${waveField}.monsterId`, "monstro ausente");
      requireValue(position === undefined || positions.includes(position), `${waveField}.position`, "posição desconhecida");
    }
  }
  requireValue(total <= maxTrechoEnemies, `${field}.room.waves`, "inimigos demais na sala");
  integer(room.intervalMs, `${field}.room.intervalMs`, 1);
  // A primeira onda precisa chegar antes do prazo do encontro.
  integer(room.approachMs, `${field}.room.approachMs`, 1, (stage.maxDurationMs ?? rules.encounterMaxMs) - 1);
  integer(room.maxAlive, `${field}.room.maxAlive`, largest, maxTrechoEnemies);
  integer(room.maxEngaged, `${field}.room.maxEngaged`, 1);
  const present = room.waves.slice(0, boss ? 1 : room.waves.length)
    .some((wave: DungeonRoom["waves"][number]) => wave.some(({ monsterId }) => monsterId === stage.monsterId));
  requireValue(present, `${field}.room.waves`, boss ? "o chefe deve surgir na primeira onda" : "monstro da etapa ausente da sala");
}

function validateDungeon(location: DungeonDefinition, definition: PveActivityDefinition) {
  const { content } = definition;
  requireValue(Array.isArray(location.stages) && location.stages.length > 0, "location.stages", "lista vazia");
  requireValue(typeof location.boss === "object" && location.boss !== null, "location.boss", "chefe ausente");
  const known = (id: unknown) => content.monsters.some((monster) => monster.id === id);
  for (const [index, stage] of dungeonStages(location).entries()) {
    const field = index < location.stages.length ? `location.stages[${index}]` : "location.boss";
    requireValue(known(stage.monsterId), `${field}.monsterId`, "monstro ausente");
    requireValue(Array.isArray(stage.allies) && stage.allies.length === 2 && stage.allies.every(known),
      `${field}.allies`, "formação inimiga inválida");
    if (stage.maxDurationMs !== undefined) integer(stage.maxDurationMs, `${field}.maxDurationMs`, 1);
    validateRewards(stage, field);
    if (stage.room !== undefined) validateRoom(stage, stage.room, field, index === location.stages.length, definition);
  }
}

function validateWaveRules(waves: WaveActivityRules, { rules, location, combatRules }: PveActivityDefinition) {
  requireValue(rules.continuousEncounters === true && location.mode === "solo",
    "rules.waves", "regra exclusiva de expedição solo contínua");
  requireValue(combatRules.versions.engineVersion === waveEngineVersion, "rules.waves", "versão do motor sem ondas");
  requireValue(location.encounters.every(({ maxDurationMs }) => maxDurationMs === undefined),
    "rules.waves", "encontro com duração própria não entra em trecho");
  const count = integer(waves.waveCount, "rules.waves.waveCount", 1, maxTrechoEnemies);
  const min = integer(waves.minGroupSize, "rules.waves.minGroupSize", 1, maxTrechoEnemies);
  const max = integer(waves.maxGroupSize, "rules.waves.maxGroupSize", min, maxTrechoEnemies);
  requireValue(count * max <= maxTrechoEnemies, "rules.waves", "inimigos demais no trecho");
  integer(waves.intervalMs, "rules.waves.intervalMs", 1);
  integer(waves.approachMs, "rules.waves.approachMs", 1);
  integer(waves.maxAlive, "rules.waves.maxAlive", max);
  integer(waves.maxEngaged, "rules.waves.maxEngaged", 1);
}

export function validatePveActivityDefinition(definition: PveActivityDefinition): void {
  const { rules, location, combatRules, content } = definition;
  identifier(rules.version, "rules.version");
  validateCurve(rules.experienceCurve);
  integer(rules.searchMs, "rules.searchMs", 1);
  integer(rules.encounterMaxMs, "rules.encounterMaxMs", 1);
  integer(rules.defeatRecoveryMs, "rules.defeatRecoveryMs", 1);
  integer(rules.maxConsecutiveFailures, "rules.maxConsecutiveFailures", 1);
  requireValue(isParty(location) ? rules.termination === "party-consecutive-failures"
    : rules.termination === undefined || rules.termination === "death-or-supplies",
    "rules.termination", "regra desconhecida");
  requireValue(rules.characterSkills === undefined || rules.characterSkills === true,
    "rules.characterSkills", "regra desconhecida");
  requireValue(rules.continuousEncounters === undefined
    || (location.mode === "solo" && rules.termination === "death-or-supplies" && rules.continuousEncounters === true),
    "rules.continuousEncounters", "regra exclusiva de expedição solo contínua");
  requireValue(rules.carryDungeonResourcesAfterVictory === undefined
    || (location.mode === "dungeon" && rules.carryDungeonResourcesAfterVictory === true),
    "rules.carryDungeonResourcesAfterVictory", "regra exclusiva de dungeon");
  requireValue(rules.restoreDungeonResourcesAfterRun === undefined
    || (location.mode === "dungeon" && rules.restoreDungeonResourcesAfterRun === true),
    "rules.restoreDungeonResourcesAfterRun", "regra exclusiva de dungeon");
  requireValue(rules.restoreDungeonResourcesOnEntry === undefined
    || (location.mode === "dungeon" && rules.restoreDungeonResourcesOnEntry === true),
    "rules.restoreDungeonResourcesOnEntry", "regra exclusiva de dungeon");
  chance(rules.rest.hpBelowBps, "rules.rest.hpBelowBps");
  chance(rules.rest.mpBelowBps, "rules.rest.mpBelowBps");
  integer(rules.rest.regenBpsPerSecond, "rules.rest.regenBpsPerSecond", 1, BPS_SCALE);
  identifier(rules.potion.itemId, "rules.potion.itemId");
  chance(rules.potion.hpBelowBps, "rules.potion.hpBelowBps");
  integer(rules.potion.healBps, "rules.potion.healBps", 1, BPS_SCALE);
  if (rules.potion.duringCombat) integer(rules.potion.hpBelowBps, "rules.potion.hpBelowBps", 1, BPS_SCALE);

  identifier(location.id, "location.id");
  requireValue(location.mode === "solo" || location.mode === "trio" || location.mode === "dungeon", "location.mode", "modo indisponível");
  integer(location.minimumLevel, "location.minimumLevel", 1);
  requireValue(content.contentVersion === combatRules.versions.contentVersion, "content.contentVersion", "versão incompatível");
  if (rules.waves !== undefined) validateWaveRules(rules.waves, definition);
  if (location.mode === "dungeon") {
    validateDungeon(location, definition);
    return;
  }
  requireValue(Array.isArray(location.encounters) && location.encounters.length > 0, "location.encounters", "lista vazia");
  let totalWeight = 0;
  for (const [index, encounter] of location.encounters.entries()) {
    const field = `location.encounters[${index}]`;
    requireValue(content.monsters.some(({ id }) => id === encounter.monsterId), `${field}.monsterId`, "monstro ausente");
    requireValue(location.mode === "trio"
      ? Array.isArray(encounter.allies) && encounter.allies.length === 2 &&
        encounter.allies.every((ally) => content.monsters.some(({ id }) => id === ally))
      : encounter.allies === undefined, `${field}.allies`, "formação inimiga inválida");
    totalWeight = integer(totalWeight + integer(encounter.weight, `${field}.weight`, 1), "location.totalWeight", 1, 2 ** 32);
    integer(encounter.experience, `${field}.experience`);
    if (encounter.maxDurationMs !== undefined) integer(encounter.maxDurationMs, `${field}.maxDurationMs`, 1);
    validateRewards(encounter, field);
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

function interpolate(phase: Omit<PvePartyRecovery, "characterId">, stats: SecondaryStats, atMs: number) {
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

function readPhase(value: unknown, party: boolean, members: readonly MemberState[]): Phase {
  const record = plainObject(value, "phase");
  switch (record.kind) {
    case "ready":
      return { kind: "ready", atMs: integer(record.atMs, "phase.atMs") };
    case "searching":
      return { kind: "searching", untilMs: integer(record.untilMs, "phase.untilMs") };
    case "recovering": {
      requireValue(!party && (record.cause === "rest" || record.cause === "defeat"), "phase.cause", "causa desconhecida");
      const startedAtMs = integer(record.startedAtMs, "phase.startedAtMs");
      return {
        kind: "recovering",
        cause: record.cause,
        startedAtMs,
        untilMs: integer(record.untilMs, "phase.untilMs", startedAtMs + 1),
        from: readResources(record.from, "phase.from"),
      };
    }
    case "party-recovering": {
      requireValue(party && Array.isArray(record.recoveries) && record.recoveries.length > 0,
        "phase.recoveries", "recuperação incompatível");
      const recoveries = record.recoveries.map((value: unknown) => {
        const recovery = plainObject(value, "phase.recovery");
        const characterId = identifierText(recovery.characterId, "phase.recovery.characterId");
        requireValue(members.some(({ character }) => character.id === characterId), "phase.recovery.characterId", "personagem ausente");
        const startedAtMs = integer(recovery.startedAtMs, "phase.recovery.startedAtMs");
        return { characterId, startedAtMs, untilMs: integer(recovery.untilMs, "phase.recovery.untilMs", startedAtMs + 1),
          from: readResources(recovery.from, "phase.recovery.from") };
      });
      requireValue(new Set(recoveries.map(({ characterId }) => characterId)).size === recoveries.length,
        "phase.recoveries", "personagem repetido");
      const untilMs = Math.max(...recoveries.map((recovery) => recovery.untilMs));
      requireValue(record.untilMs === untilMs, "phase.untilMs", "fim de recuperação incompatível");
      return { kind: "party-recovering", recoveries, untilMs };
    }
    case "fighting":
      return {
        kind: "fighting",
        startedAtMs: integer(record.startedAtMs, "phase.startedAtMs"),
        monsterId: identifierText(record.monsterId, "phase.monsterId"),
        encounterIndex: integer(record.encounterIndex, "phase.encounterIndex"),
        combat: plainObject(record.combat, "phase.combat"),
        ...(record.rewardedKills === undefined ? {}
          : { rewardedKills: integer(record.rewardedKills, "phase.rewardedKills", 0, maxTrechoEnemies) }),
      };
    case "ended":
      return { kind: "ended", atMs: integer(record.atMs, "phase.atMs") };
    default:
      throw new RangeError("phase.kind: fase desconhecida");
  }
}

interface MemberState {
  readonly character: CharacterState;
  readonly position: CombatPosition;
  resources: CombatResources;
}

function readMember(value: unknown, definition: PveActivityDefinition): MemberState {
  const member = plainObject(value, "member");
  const character = plainObject(member.character, "character");
  requireValue(typeof character.experience === "string" && /^(0|[1-9][0-9]{0,18})$/.test(character.experience),
    "character.experience", "esperada string decimal canônica");
  const experience = BigInt(character.experience);
  requireValue(experience <= maxStoredQuantity, "character.experience", "fora do limite");
  const position = definition.location.mode === "solo" ? "front" : positions.find((value) => value === character.position);
  requireValue(position !== undefined, "character.position", "posição desconhecida");
  return {
    character: readCharacter(character, experience, definition),
    position,
    resources: readResources(member.resources, "resources"),
  };
}

function validateParty(members: readonly MemberState[]): asserts members is readonly [MemberState, MemberState, MemberState] {
  requireValue(members.length === 3, "members", "trio obrigatório");
  requireValue(new Set(members.map(({ character }) => character.id)).size === 3 &&
    new Set(members.map(({ character }) => character.classId)).size === 3 &&
    positions.every((position) => members.some((member) => member.position === position)),
  "members", "trio exige personagens, classes e posições distintos");
}

function orderParty(members: MemberState[]) {
  members.sort((a, b) => positions.indexOf(a.position) - positions.indexOf(b.position));
  validateParty(members);
  return members;
}

interface ActivityState {
  readonly seed: string;
  processedMs: number;
  readonly members: readonly [MemberState, ...MemberState[]];
  phase: Phase;
  nextEncounterIndex: number;
  consecutiveFailures: number;
  /** Etapa atual da run; presente somente em dungeons. */
  stageIndex?: number;
  readonly requiresReservedPotions?: boolean;
  readonly potionThresholdBps?: number;
  continuity?: SoloEncounterContinuity;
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
  let members: ActivityState["members"];
  const { location } = definition;
  if (isParty(location)) {
    requireValue(Array.isArray(record.members) && record.members.length === 3, "checkpoint.members", "trio obrigatório");
    members = orderParty(record.members.map((member: unknown) => readMember(member, definition)));
  } else {
    members = [readMember(record, definition)];
  }
  const requiresReservedPotions = record.requiresReservedPotions;
  const potionThresholdBps = activityPotionThreshold(definition, record.potionThresholdBps, true);
  requireValue(definition.rules.termination === "death-or-supplies"
    ? typeof requiresReservedPotions === "boolean" : requiresReservedPotions === undefined,
  "checkpoint.requiresReservedPotions", "política incompatível");
  if (location.mode !== "dungeon") requireValue(record.stageIndex === undefined, "checkpoint.stageIndex", "etapa fora de dungeon");
  requireValue(definition.rules.continuousEncounters || record.continuity === undefined,
    "checkpoint.continuity", "política incompatível");
  const phase = readPhase(record.phase, isParty(location), members);
  requireValue(phase.kind !== "fighting" || (phase.rewardedKills !== undefined) === (definition.rules.waves !== undefined),
    "phase.rewardedKills", "política incompatível");
  return {
    seed: readSeed(record.seed),
    processedMs: integer(record.processedMs, "checkpoint.processedMs"),
    members,
    phase,
    nextEncounterIndex: integer(record.nextEncounterIndex, "checkpoint.nextEncounterIndex"),
    consecutiveFailures: integer(record.consecutiveFailures, "checkpoint.consecutiveFailures"),
    ...(location.mode === "dungeon"
      ? { stageIndex: integer(record.stageIndex, "checkpoint.stageIndex", 0, location.stages.length) } : {}),
    ...(typeof requiresReservedPotions === "boolean" ? { requiresReservedPotions } : {}),
    ...(potionThresholdBps === undefined ? {} : { potionThresholdBps }),
    ...(record.continuity === undefined ? {} : { continuity: readSoloEncounterContinuity(record.continuity) }),
    random: restoreRandomState(record.random),
  };
}

function readSeed(seed: unknown): string {
  requireValue(typeof seed === "string" && seed.length >= 1 && seed.length <= 200, "seed", "esperado texto com 1 a 200 unidades");
  return seed;
}

function writeCharacter(character: CharacterState): PveActivityCheckpoint["character"] {
  return {
    id: character.id,
    classId: character.classId,
    level: character.level,
    experience: character.experience.toString(),
    allocated: { ...character.allocated },
    modifiers: character.modifiers.map((modifier) => ({ ...modifier })),
    weaponId: character.weaponId,
    ...(character.skillLoadout === undefined ? {} : { skillLoadout: character.skillLoadout }),
  };
}

function checkpointBase(state: ActivityState, definition: PveActivityDefinition) {
  return {
    schemaVersion: PVE_ACTIVITY_SCHEMA_VERSION,
    activityVersion: definition.rules.version,
    locationId: definition.location.id,
    seed: state.seed,
    processedMs: state.processedMs,
    nextEncounterIndex: state.nextEncounterIndex,
    consecutiveFailures: state.consecutiveFailures,
    random: state.random,
    ...(state.potionThresholdBps === undefined ? {} : { potionThresholdBps: state.potionThresholdBps }),
  } as const;
}

function writeCheckpoint(state: ActivityState, definition: PveActivityDefinition): PveActivityCheckpoint {
  const [member] = state.members;
  requireValue(state.phase.kind !== "party-recovering", "phase", "fase incompatível");
  return {
    ...checkpointBase(state, definition),
    character: writeCharacter(member.character),
    resources: { ...member.resources },
    phase: state.phase,
    ...(state.requiresReservedPotions === undefined ? {} : { requiresReservedPotions: state.requiresReservedPotions }),
    ...(state.continuity === undefined ? {} : { continuity: state.continuity }),
  };
}

function writePartyCheckpoint(state: ActivityState, definition: PveActivityDefinition): PvePartyCheckpoint {
  requireValue(state.phase.kind !== "recovering", "phase", "fase incompatível");
  return {
    ...checkpointBase(state, definition),
    members: state.members.map(({ character, position, resources }) => ({
      character: { ...writeCharacter(character), position }, resources: { ...resources },
    })),
    phase: state.phase,
    ...(state.stageIndex === undefined ? {} : { stageIndex: state.stageIndex }),
  };
}

// Execução

class BatchAccumulator {
  experience = 0n;
  gold = 0n;
  readonly loot = new Map<string, bigint>();
  readonly equipmentDrops: EquipmentDrop[] = [];
  potionsUsed = 0n;
  endedAtMs: number | null = null;
  endReason: PveActivityBatch["endReason"] | PvePartyBatch["endReason"];
  readonly totals = { victories: 0, defeats: 0, draws: 0, interrupted: 0 };
  clears = 0;
  lastEncounter: PveEncounterRecord<EncounterInput> | null = null;
  dungeonRun: PveDungeonRunWitness | undefined;
  lastCompletedDungeonRun: PveDungeonRunWitness | undefined;
  dungeonHighestStage: number | undefined;
  readonly encounters: NonNullable<PveActivityBatch["encounters"]>[number][] | undefined;

  constructor(collectEncounters: boolean) {
    this.encounters = collectEncounters ? [] : undefined;
  }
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

function playerSnapshot({ character, position, resources }: MemberState, definition: PveActivityDefinition): CharacterSnapshot {
  const stats = characterStats(definition, character);
  return {
    kind: "character",
    id: character.id,
    classId: character.classId,
    level: character.level,
    position,
    primaryStats: stats.primaryStats,
    secondaryStats: stats.secondaryStats,
    resources: reconcileCombatResources(resources, stats.secondaryStats),
    build: { weaponId: character.weaponId, ...(character.skillLoadout ?? { actions: [], passives: [] }) },
  };
}

function enemySnapshot(definition: PveActivityDefinition, monsterId: string, position: CombatPosition): MonsterSnapshot {
  const monster = definition.content.monsters.find(({ id }) => id === monsterId);
  requireValue(monster !== undefined, "phase.monsterId", "monstro ausente");
  return {
    kind: "monster",
    id: position === "front" ? enemyId : `${enemyId}-${position}`,
    monsterId: monster.id,
    level: monster.level,
    position,
    primaryStats: monster.primaryStats,
    secondaryStats: monster.secondaryStats,
    resources: { hp: monster.secondaryStats.maxHp, mp: monster.secondaryStats.maxMp },
    build: monster.build,
  };
}

interface EncounterSpec {
  readonly monsterId: string;
  readonly allies?: readonly [string, string];
  readonly maxDurationMs?: number;
  readonly room?: DungeonRoom;
}

/** Os IDs com dois dígitos mantêm a ordem textual igual à ordem de entrada. */
function waveEnemyId(index: number): string {
  return `${enemyId}-${String(index + 1).padStart(2, "0")}`;
}

/** Inimigos e plano de ondas de uma sala, na ordem do conteúdo. */
function roomFormation(definition: PveActivityDefinition, room: DungeonRoom): Pick<PveTrioInput, "enemies" | "waves"> {
  const enemies: MonsterSnapshot[] = [];
  const waves = room.waves.map((wave) => wave.map(({ monsterId, position = "front" }) => {
    const id = waveEnemyId(enemies.length);
    enemies.push({ ...enemySnapshot(definition, monsterId, position), id });
    return id;
  }));
  const [head, ...tail] = enemies;
  requireValue(head !== undefined, "location.room", "sala sem inimigos");
  const { intervalMs, approachMs, maxAlive, maxEngaged } = room;
  return { enemies: [head, ...tail], waves: { waves, intervalMs, approachMs, maxAlive, maxEngaged } };
}

/** O combate retomado precisa ser o da sala definida (ou o de uma etapa sem sala). */
function requireSavedRoom(definition: PveActivityDefinition, room: DungeonRoom | undefined, saved: EncounterInput) {
  const shape = ({ enemies, waves }: Pick<PveTrioInput, "enemies" | "waves">) =>
    JSON.stringify([enemies.map(({ id, monsterId, position }) => [id, monsterId, position]), waves]);
  requireValue(room === undefined ? saved.waves === undefined : shape(saved) === shape(roomFormation(definition, room)),
    "phase.combat", "combate incompatível com a sala da etapa");
}

function currentStage(state: ActivityState, location: DungeonDefinition): DungeonStage {
  const stage = dungeonStages(location)[state.stageIndex ?? -1];
  requireValue(stage !== undefined, "checkpoint.stageIndex", "etapa ausente");
  return stage;
}

function encounterInput(state: ActivityState, definition: PveActivityDefinition, encounter: EncounterSpec, index: number, available: bigint): EncounterInput {
  const { itemId, healBps } = definition.rules.potion;
  const thresholdBps = state.potionThresholdBps;
  const base = {
    versions: definition.combatRules.versions,
    seed: `${state.seed}:${index}`,
    maxDurationMs: encounter.maxDurationMs ?? definition.rules.encounterMaxMs,
    consumables: thresholdBps === undefined ? [] : [{ itemId, quantity: available }],
    ...(thresholdBps === undefined ? {} : { autoPotion: { itemId, thresholdBps, healBps } }),
  };
  const [front, middle, rear] = state.members;
  const player = playerSnapshot(front, definition);
  if (encounter.room !== undefined) {
    requireValue(middle !== undefined && rear !== undefined, "members", "trio obrigatório");
    return {
      ...base, mode: "pve-trio",
      players: [player, playerSnapshot(middle, definition), playerSnapshot(rear, definition)],
      ...roomFormation(definition, encounter.room),
    };
  }
  const enemy = enemySnapshot(definition, encounter.monsterId, "front");
  if (encounter.allies === undefined) {
    return { ...base, mode: "pve-solo", players: [player], enemies: [enemy],
      ...(definition.rules.continuousEncounters ? { continuity: state.continuity ?? null } : {}),
    };
  }
  requireValue(middle !== undefined && rear !== undefined, "members", "trio obrigatório");
  return {
    ...base, mode: "pve-trio",
    players: [player, playerSnapshot(middle, definition), playerSnapshot(rear, definition)],
    enemies: [enemy, enemySnapshot(definition, encounter.allies[0], "middle"), enemySnapshot(definition, encounter.allies[1], "rear")],
  };
}

/** Sorteia as ondas do trecho com o gerador da atividade: tamanho de cada grupo e, por inimigo, o monstro. */
function trechoInput(
  state: ActivityState, definition: PveActivityDefinition, location: LocationDefinition, rules: WaveActivityRules,
  index: number, available: bigint,
): PveSoloInput {
  const enemies: MonsterSnapshot[] = [];
  const waves: string[][] = [];
  let first: LocationEncounter | undefined;
  for (let wave = 0; wave < rules.waveCount; wave += 1) {
    const size = rules.minGroupSize + draw(state, rules.maxGroupSize - rules.minGroupSize + 1);
    const ids: string[] = [];
    for (let member = 0; member < size; member += 1) {
      const encounter = pickEncounter(state, location);
      first ??= encounter;
      const id = waveEnemyId(enemies.length);
      enemies.push({ ...enemySnapshot(definition, encounter.monsterId, "front"), id });
      ids.push(id);
    }
    waves.push(ids);
  }
  requireValue(first !== undefined, "rules.waves", "trecho sem inimigos");
  const input = encounterInput(state, definition, first, index, available);
  const [head, ...tail] = enemies;
  requireValue(input.mode === "pve-solo" && head !== undefined, "rules.waves", "trecho solo");
  const { intervalMs, approachMs, maxAlive, maxEngaged } = rules;
  return { ...input, enemies: [head, ...tail], waves: { waves, intervalMs, approachMs, maxAlive, maxEngaged } };
}

function encounterOutcome(outcome: CombatOutcome): PveEncounterRecord["outcome"] {
  if (outcome.kind === "draw") return "draw";
  return outcome.winner === "players" ? "victory" : "defeat";
}

/** Recupera a entrada inicial de um combate em andamento a partir do checkpoint de combate já gravado. */
function savedEncounterInput(combat: unknown, mode: ActivityLocation["mode"]): EncounterInput {
  const input = decodeCheckpointInput(readCheckpointInput(readCombatCheckpoint(combat).initialInput));
  requireValue(input.mode === (mode === "solo" ? "pve-solo" : "pve-trio"), "phase.combat", "modo de combate incompatível");
  return input;
}

function combatResult(result: CombatAdvanceResult) {
  if (result.status === "technical-failure") throw new RangeError(`combat: ${result.reason}: ${result.message}`);
  return result;
}

function characterResources(characterId: string, combatants: readonly (CombatResources & { combatantId: string })[]) {
  const entry = combatants.find(({ combatantId }) => combatantId === characterId);
  requireValue(entry !== undefined, "combat", "personagem ausente do combate");
  return { hp: entry.hp, mp: entry.mp };
}

/** Sorteia a raridade somente quando o drop define pesos, preservando a sequência das versões sem raridade. */
function drawRarity(state: ActivityState, weights: RarityWeights | undefined): EquipmentRarity {
  if (weights === undefined) return "common";
  let roll = draw(state, BPS_SCALE);
  for (const [index, weight] of weights.entries()) {
    if (roll < weight) return equipmentRarities[index] ?? "common";
    roll -= weight;
  }
  return "common";
}

function grantRewards(state: ActivityState, rewards: Pick<DungeonStage, "gold" | "drops">, batch: BatchAccumulator) {
  batch.gold += BigInt(rewards.gold.min + draw(state, rewards.gold.max - rewards.gold.min + 1));
  for (const drop of rewards.drops) {
    if (draw(state, BPS_SCALE) >= drop.chanceBps) continue;
    if (drop.kind === "stack") {
      batch.loot.set(drop.itemId, (batch.loot.get(drop.itemId) ?? 0n) + BigInt(drop.quantity));
    } else {
      batch.equipmentDrops.push({ definitionId: drop.definitionId, rarity: drawRarity(state, drop.rarityWeights) });
    }
  }
}

function grantVictory(state: ActivityState, encounter: LocationEncounter, definition: PveActivityDefinition, batch: BatchAccumulator) {
  batch.totals.victories += 1;
  state.consecutiveFailures = 0;
  const experience = BigInt(encounter.experience);
  batch.experience += experience;
  for (const member of state.members) {
    const { character } = member;
    requireValue(character.experience + experience <= maxStoredQuantity, "character.experience", "limite excedido");
    character.experience += experience;
    const level = levelForExperience(character.experience, definition.rules.experienceCurve);
    if (level > character.level) {
      character.level = level;
      member.resources = reconcileCombatResources(member.resources, characterStats(definition, character).secondaryStats);
    }
  }
  grantRewards(state, encounter, batch);
}

function applyPotion(resources: CombatResources, stats: SecondaryStats, rules: PveActivityRules, potions: { available: bigint }, batch: BatchAccumulator) {
  potions.available -= 1n;
  batch.potionsUsed += 1n;
  const healed = Math.max(1, Number((BigInt(stats.maxHp) * BigInt(rules.potion.healBps)) / BigInt(BPS_SCALE)));
  return { hp: Math.min(stats.maxHp, resources.hp + healed), mp: resources.mp };
}

function restRequired(resources: CombatResources, stats: SecondaryStats, rules: PveActivityRules) {
  return belowBps(resources.hp, stats.maxHp, rules.rest.hpBelowBps) || belowBps(resources.mp, stats.maxMp, rules.rest.mpBelowBps);
}

function prepareParty(state: ActivityState, definition: PveActivityDefinition, atMs: number, potions: { available: bigint }, batch: BatchAccumulator, allowRecovery = true) {
  const { rules } = definition;
  const recoveries: PvePartyRecovery[] = [];
  for (const member of state.members) {
    const stats = characterStats(definition, member.character).secondaryStats;
    let resources = reconcileCombatResources(member.resources, stats);
    if (!rules.potion.duringCombat && resources.hp > 0 && potions.available > 0n
      && belowBps(resources.hp, stats.maxHp, rules.potion.hpBelowBps)) {
      resources = applyPotion(resources, stats, rules, potions, batch);
    }
    member.resources = resources;
    if (!allowRecovery) continue;
    const duration = resources.hp === 0 ? rules.defeatRecoveryMs : restRequired(resources, stats, rules)
      ? restDurationMs(resources, stats, rules.rest.regenBpsPerSecond) : 0;
    if (duration > 0) recoveries.push({
      characterId: member.character.id, startedAtMs: atMs, untilMs: atMs + duration, from: resources,
    });
  }
  state.phase = recoveries.length > 0
    ? { kind: "party-recovering", recoveries, untilMs: Math.max(...recoveries.map(({ untilMs }) => untilMs)) }
    : { kind: "searching", untilMs: atMs + rules.searchMs };
}

function prepareNextEncounter(
  state: ActivityState, definition: PveActivityDefinition, atMs: number, potions: { available: bigint }, batch: BatchAccumulator,
  afterCombat = false,
) {
  if (isParty(definition.location)) {
    prepareParty(state, definition, atMs, potions, batch);
    return;
  }
  const [member] = state.members;
  const { rules } = definition;
  const stats = characterStats(definition, member.character).secondaryStats;
  let resources = reconcileCombatResources(member.resources, stats);
  if (resources.hp === 0) {
    member.resources = resources;
    state.phase = { kind: "recovering", cause: "defeat", startedAtMs: atMs, untilMs: atMs + rules.defeatRecoveryMs, from: resources };
    return;
  }
  if (state.potionThresholdBps !== undefined) {
    if (state.requiresReservedPotions && potions.available === 0n && needsPotion(resources.hp, stats.maxHp, state.potionThresholdBps)) {
      member.resources = resources;
      state.phase = { kind: "ended", atMs };
      batch.endedAtMs = atMs;
      batch.endReason = "supplies";
      return;
    }
  } else if (belowBps(resources.hp, stats.maxHp, rules.potion.hpBelowBps)) {
    if (potions.available > 0n) {
      resources = applyPotion(resources, stats, rules, potions, batch);
    } else if (state.requiresReservedPotions) {
      member.resources = resources;
      state.phase = { kind: "ended", atMs };
      batch.endedAtMs = atMs;
      batch.endReason = "supplies";
      return;
    }
  }
  member.resources = resources;
  if (!rules.continuousEncounters && restRequired(resources, stats, rules)) {
    const untilMs = atMs + restDurationMs(resources, stats, rules.rest.regenBpsPerSecond);
    state.phase = { kind: "recovering", cause: "rest", startedAtMs: atMs, untilMs, from: resources };
    return;
  }
  state.phase = { kind: "searching", untilMs: atMs + (afterCombat && rules.continuousEncounters ? 0 : rules.searchMs) };
}

function runUntil(state: ActivityState, definition: PveActivityDefinition, input: PveActivityAdvance, potions: { available: bigint }, batch: BatchAccumulator) {
  const { untilMs } = input;
  const combatOptions = { deferTimeoutAtCutoff: definition.rules.termination !== undefined };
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
      const { location, rules } = definition;
      const encounterIndex = state.nextEncounterIndex;
      let monsterId: string;
      let combatInput: EncounterInput;
      if (rules.waves !== undefined && location.mode === "solo") {
        combatInput = trechoInput(state, definition, location, rules.waves, encounterIndex, potions.available);
        monsterId = combatInput.enemies[0].monsterId;
      } else {
        const encounter = location.mode === "dungeon" ? currentStage(state, location) : pickEncounter(state, location);
        combatInput = encounterInput(state, definition, encounter, encounterIndex, potions.available);
        monsterId = encounter.monsterId;
      }
      state.nextEncounterIndex += 1;
      delete state.continuity;
      const result = combatResult(advanceCombat(combatInput, definition.combatRules, definition.content, untilMs - phase.untilMs, combatOptions));
      settleCombat(state, definition, input, potions, batch, { startedAtMs: phase.untilMs, monsterId, encounterIndex }, combatInput, result);
      if (state.phase.kind === "fighting") return;
      continue;
    }
    if (phase.kind === "party-recovering") {
      for (const member of state.members) {
        const recovery = phase.recoveries.find(({ characterId }) => characterId === member.character.id);
        if (recovery !== undefined) {
          member.resources = interpolate(recovery, characterStats(definition, member.character).secondaryStats, untilMs);
        }
      }
      if (phase.untilMs >= untilMs) return;
      state.phase = { kind: "searching", untilMs: phase.untilMs + definition.rules.searchMs };
      continue;
    }
    if (phase.kind === "recovering") {
      const [member] = state.members;
      if (phase.untilMs >= untilMs) {
        member.resources = interpolate(phase, characterStats(definition, member.character).secondaryStats, untilMs);
        return;
      }
      member.resources = fullResources(characterStats(definition, member.character).secondaryStats);
      state.phase = { kind: "searching", untilMs: phase.untilMs + definition.rules.searchMs };
      continue;
    }
    const result = combatResult(resumeCombat(phase.combat, definition.combatRules, definition.content, untilMs - phase.startedAtMs, combatOptions));
    const saved = savedEncounterInput(phase.combat, definition.location.mode);
    const { location } = definition;
    if (location.mode === "dungeon") requireSavedRoom(definition, currentStage(state, location).room, saved);
    settleCombat(state, definition, input, potions, batch, phase, saved, result);
    if (state.phase.kind === "fighting") return;
  }
}

/**
 * Recompensa os abates ainda não pagos do trecho, na ordem das quedas. Devolve o total já pago, que o
 * checkpoint da fase registra e que precisa coincidir com as quedas do combate gravado.
 */
function grantKills(
  state: ActivityState, definition: PveActivityDefinition, batch: BatchAccumulator, combatInput: EncounterInput,
  result: Exclude<CombatAdvanceResult, { status: "technical-failure" }>, rewarded: number | undefined,
): number {
  const { location } = definition;
  requireValue(location.mode === "solo", "rules.waves", "modo incompatível");
  const defeated = result.status === "in-progress" ? result.checkpoint.waves?.defeated : result.defeated;
  requireValue(defeated !== undefined, "combat.defeated", "quedas ausentes do resultado");
  let paid = 0;
  if (state.phase.kind === "fighting") {
    const saved = plainObject(readCombatCheckpoint(state.phase.combat).waves, "combat.waves").defeated;
    requireValue(Array.isArray(saved) && saved.length === rewarded, "phase.rewardedKills", "abates incompatíveis com o combate");
    paid = saved.length;
  }
  for (const id of defeated.slice(paid)) {
    const monsterId = combatInput.enemies.find((enemy) => enemy.id === id)?.monsterId;
    const encounter = location.encounters.find((candidate) => candidate.monsterId === monsterId);
    requireValue(encounter !== undefined, "combat.defeated", "inimigo ausente na localidade");
    grantVictory(state, encounter, definition, batch);
  }
  return defeated.length;
}

function settleCombat(
  state: ActivityState,
  definition: PveActivityDefinition,
  { closing, untilMs }: PveActivityAdvance,
  potions: { available: bigint },
  batch: BatchAccumulator,
  fight: { startedAtMs: number; monsterId: string; encounterIndex: number; rewardedKills?: number },
  combatInput: EncounterInput,
  result: Exclude<CombatAdvanceResult, { status: "technical-failure" }>,
) {
  const stageIndex = state.stageIndex;
  if (definition.location.mode === "dungeon" && stageIndex !== undefined) {
    batch.dungeonHighestStage = Math.max(batch.dungeonHighestStage ?? 0, stageIndex);
    const runStart = fight.encounterIndex - stageIndex;
    const current = batch.dungeonRun?.runStart === runStart ? batch.dungeonRun : undefined;
    batch.dungeonRun = {
      ...current, runStart, reachedStage: stageIndex, completedStages: current?.completedStages ?? [],
    };
  }
  if (combatInput.autoPotion !== undefined) {
    const itemId = combatInput.autoPotion.itemId;
    const budget = combatInput.consumables.find((stack) => stack.itemId === itemId)?.quantity ?? 0n;
    const previous = state.phase.kind === "fighting" ? readCombatCheckpoint(state.phase.combat).potionsUsed : "0";
    const current = result.status === "in-progress" ? result.checkpoint.potionsUsed : result.potionsUsed;
    requireValue(typeof previous === "string" && typeof current === "string", "combat.potionsUsed", "consumo ausente");
    const used = BigInt(current) - BigInt(previous);
    requireValue(budget - BigInt(previous) === potions.available && used >= 0n && used <= potions.available,
      "combat.potionsUsed", "consumo incompatível com a reserva");
    potions.available -= used;
    batch.potionsUsed += used;
  }
  if (result.status === "in-progress") {
    for (const member of state.members) member.resources = characterResources(member.character.id, result.checkpoint.combatants);
    const rewardedKills = definition.rules.waves === undefined
      ? undefined : grantKills(state, definition, batch, combatInput, result, fight.rewardedKills);
    if (closing) {
      batch.totals.interrupted += 1;
      state.phase = { kind: "ended", atMs: untilMs };
      return;
    }
    state.phase = { kind: "fighting", ...fight, combat: result.checkpoint,
      ...(rewardedKills === undefined ? {} : { rewardedKills }) };
    return;
  }
  const endedAtMs = fight.startedAtMs + result.durationMs;
  const expedition = definition.rules.termination === "death-or-supplies";
  const encounterSummary = {
    monsterId: fight.monsterId, startedAtMs: fight.startedAtMs, durationMs: result.durationMs, outcome: encounterOutcome(result.outcome),
  };
  batch.encounters?.push({ ...encounterSummary,
    ...(combatInput.mode === "pve-solo" && combatInput.waves !== undefined ? { input: combatInput } : {}) });
  batch.lastEncounter = {
    encounterIndex: fight.encounterIndex, ...encounterSummary,
    ...(state.stageIndex === undefined ? {} : { stageIndex: state.stageIndex }),
    input: combatInput,
  };
  for (const member of state.members) member.resources = characterResources(member.character.id, result.finalResources);
  const { location } = definition;
  if (location.mode === "dungeon") {
    const run = batch.dungeonRun;
    if (run && combatInput.mode === "pve-trio") {
      const outcome = encounterSummary.outcome;
      const fallen = combatInput.players.some(({ id, resources }) =>
        resources.hp > 0 && characterResources(id, result.finalResources).hp === 0);
      const terminal = outcome !== "victory" || run.reachedStage === location.stages.length;
      const updated: PveDungeonRunWitness = {
        ...run, completedStages: [...run.completedStages, run.reachedStage],
        ...(terminal ? { outcome } : {}),
        ...(run.firstFall === undefined && fallen ? { firstFall: { ...batch.lastEncounter, input: combatInput } } : {}),
      };
      if (terminal) {
        batch.lastCompletedDungeonRun = updated;
        batch.dungeonRun = undefined;
      } else batch.dungeonRun = updated;
    }
    settleDungeonStage(state, location, definition, potions, batch, fight, result.outcome, endedAtMs);
    return;
  }
  const encounter = location.encounters.find(({ monsterId }) => monsterId === fight.monsterId);
  requireValue(encounter !== undefined, "phase.monsterId", "encontro ausente na localidade");
  const trecho = definition.rules.waves !== undefined;
  // Com ondas, cada abate vale uma vitória, inclusive em trecho perdido ou empatado.
  if (trecho) grantKills(state, definition, batch, combatInput, result, fight.rewardedKills);
  if (result.outcome.kind === "victory" && result.outcome.winner === "players") {
    if (!trecho) grantVictory(state, encounter, definition, batch);
  } else {
    if (result.outcome.kind === "draw") batch.totals.draws += 1;
    else batch.totals.defeats += 1;
    if (location.mode === "trio") {
      const wiped = state.members.every(({ resources }) => resources.hp === 0);
      state.consecutiveFailures = wiped ? state.consecutiveFailures + 1 : 0;
    } else if (!expedition) state.consecutiveFailures += 1;
    if (state.consecutiveFailures >= definition.rules.maxConsecutiveFailures) {
      state.phase = { kind: "ended", atMs: endedAtMs };
      batch.endedAtMs = endedAtMs;
      if (location.mode === "trio") batch.endReason = "defeat-limit";
      return;
    }
  }
  if (expedition && state.members[0].resources.hp === 0) {
    state.phase = { kind: "ended", atMs: endedAtMs };
    batch.endedAtMs = endedAtMs;
    batch.endReason = "death";
    return;
  }
  if (definition.rules.continuousEncounters) {
    requireValue(result.continuity !== undefined, "combat", "recargas ausentes do resultado");
    state.continuity = result.continuity;
  }
  prepareNextEncounter(state, definition, endedAtMs, potions, batch, true);
}

/**
 * D-291: a vitória concede ouro e drops da etapa, sem XP (D-290), e avança a run. Qualquer outro desfecho
 * falha a run, que recomeça na primeira etapa. Só a conclusão da run zera as falhas consecutivas.
 */
function settleDungeonStage(
  state: ActivityState, location: DungeonDefinition, definition: PveActivityDefinition, potions: { available: bigint },
  batch: BatchAccumulator, fight: { monsterId: string }, outcome: CombatOutcome, endedAtMs: number,
) {
  const stage = currentStage(state, location);
  requireValue(stage.monsterId === fight.monsterId, "phase.monsterId", "etapa incompatível");
  const won = outcome.kind === "victory" && outcome.winner === "players";
  if (won) {
    batch.totals.victories += 1;
    grantRewards(state, stage, batch);
    const next = (state.stageIndex ?? 0) + 1;
    if (next > location.stages.length) {
      state.stageIndex = 0;
      state.consecutiveFailures = 0;
      batch.clears += 1;
    } else {
      state.stageIndex = next;
    }
  } else {
    if (outcome.kind === "draw") batch.totals.draws += 1;
    else batch.totals.defeats += 1;
    state.stageIndex = 0;
    state.consecutiveFailures += 1;
  }
  if (state.stageIndex === 0 && definition.rules.restoreDungeonResourcesAfterRun) {
    for (const member of state.members) {
      member.resources = fullResources(characterStats(definition, member.character).secondaryStats);
    }
  }
  if (!won && state.consecutiveFailures >= definition.rules.maxConsecutiveFailures) {
    state.phase = { kind: "ended", atMs: endedAtMs };
    batch.endedAtMs = endedAtMs;
    batch.endReason = "defeat-limit";
    return;
  }
  prepareParty(state, definition, endedAtMs, potions, batch, !(won && definition.rules.carryDungeonResourcesAfterVictory));
}

function reservedPotions(reserved: readonly PveActivityStack[], itemId: string): bigint {
  let total = 0n;
  for (const [index, { itemId: id, quantity }] of reserved.entries()) {
    requireValue(typeof quantity === "bigint" && quantity >= 0n && quantity <= maxStoredQuantity, `reserved[${index}].quantity`, "quantidade inválida");
    if (id === itemId) total += quantity;
  }
  return total;
}

function createMember(character: PveActivityCharacter, position: CombatPosition, definition: PveActivityDefinition): MemberState {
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
  const resources = character.resources === null ? null : readResources(character.resources, "character.resources");
  return { character: characterState, position,
    resources: resources === null || definition.rules.restoreDungeonResourcesOnEntry || (definition.rules.continuousEncounters && resources.hp === 0)
      ? fullResources(stats) : reconcileCombatResources(resources, stats),
  };
}

function activityPotionThreshold(definition: PveActivityDefinition, value: unknown, checkpoint = false): number | undefined {
  if (!definition.rules.potion.duringCombat) {
    requireValue(value === undefined, "potionThresholdBps", "política incompatível");
    return undefined;
  }
  return integer(value === undefined && !checkpoint ? definition.rules.potion.hpBelowBps : value, "potionThresholdBps", 1, BPS_SCALE);
}

interface ActivityStart {
  readonly seed: string;
  readonly reserved: readonly PveActivityStack[];
  readonly potionThresholdBps?: number;
}

function initialState(
  members: ActivityState["members"], input: ActivityStart,
  definition: PveActivityDefinition,
): ActivityState {
  const seed = readSeed(input.seed);
  const potions = reservedPotions(input.reserved, definition.rules.potion.itemId);
  const potionThresholdBps = activityPotionThreshold(definition, input.potionThresholdBps);
  return {
    seed,
    processedMs: 0,
    members,
    phase: { kind: "ready", atMs: 0 },
    nextEncounterIndex: 0,
    consecutiveFailures: 0,
    ...(definition.location.mode === "dungeon" ? { stageIndex: 0 } : {}),
    ...(definition.rules.termination === "death-or-supplies" ? { requiresReservedPotions: potions > 0n } : {}),
    ...(potionThresholdBps === undefined ? {} : { potionThresholdBps }),
    random: createRandomState(seed, "pve-activity", definition.location.id),
  };
}

export function startPveActivity(
  input: ActivityStart & { readonly character: PveActivityCharacter },
  definition: PveActivityDefinition,
): PveActivityCheckpoint {
  validatePveActivityDefinition(definition);
  requireValue(definition.location.mode === "solo", "location.mode", "modo incompatível");
  return writeCheckpoint(initialState([createMember(input.character, "front", definition)], input, definition), definition);
}

export function startPveParty(
  input: ActivityStart & { readonly party: PveParty },
  definition: PveActivityDefinition,
): PvePartyCheckpoint {
  validatePveActivityDefinition(definition);
  requireValue(isParty(definition.location), "location.mode", "modo incompatível");
  const members = orderParty(input.party.map((character: PvePartyCharacter) => createMember(character, character.position, definition)));
  return writePartyCheckpoint(initialState(members, input, definition), definition);
}

function advanceActivity(checkpoint: unknown, definition: PveActivityDefinition, input: PveActivityAdvance) {
  validatePveActivityDefinition(definition);
  const state = readCheckpoint(checkpoint, definition);
  integer(input.untilMs, "untilMs", state.processedMs);
  requireValue(input.closing || input.untilMs > state.processedMs, "untilMs", "intervalo vazio sem encerramento");
  const potions = { available: reservedPotions(input.reserved, definition.rules.potion.itemId) };
  const batch = new BatchAccumulator(input.collectEncounters === true);
  runUntil(state, definition, input, potions, batch);
  if (input.closing && state.phase.kind !== "ended") {
    state.phase = { kind: "ended", atMs: input.untilMs };
  }
  state.processedMs = batch.endedAtMs ?? input.untilMs;
  return { state, batch, rewards: {
    gold: batch.gold,
    loot: Array.from(batch.loot, ([itemId, quantity]) => ({ itemId, quantity })).toSorted((a, b) => (a.itemId < b.itemId ? -1 : 1)),
    equipmentGrants: batch.equipmentDrops.map(({ definitionId }) => definitionId),
    equipmentDrops: batch.equipmentDrops.map((drop) => ({ ...drop })),
    consumed: batch.potionsUsed === 0n ? [] : [{ itemId: definition.rules.potion.itemId, quantity: batch.potionsUsed }],
    endedAtMs: batch.endedAtMs,
    totals: { ...batch.totals },
    ...(batch.encounters === undefined ? {} : { encounters: batch.encounters }),
  } };
}

/** Processa os eventos em [processedMs, untilMs). Não altera o checkpoint recebido. */
export function advancePveActivity(checkpoint: unknown, definition: PveActivityDefinition, input: PveActivityAdvance): PveActivityBatch {
  requireValue(definition.location.mode === "solo", "location.mode", "modo incompatível");
  const { state, batch, rewards } = advanceActivity(checkpoint, definition, input);
  const [member] = state.members;
  const { endReason, lastEncounter } = batch;
  requireValue(endReason !== "defeat-limit" && lastEncounter?.input.mode !== "pve-trio", "batch", "modo incompatível");
  return {
    ...rewards, checkpoint: writeCheckpoint(state, definition),
    resources: { ...member.resources }, level: member.character.level, experience: batch.experience,
    ...(endReason === undefined ? {} : { endReason }),
    lastEncounter: lastEncounter === null ? null : { ...lastEncounter, input: lastEncounter.input },
  };
}

export function advancePveParty(checkpoint: unknown, definition: PveActivityDefinition, input: PveActivityAdvance): PvePartyBatch {
  requireValue(isParty(definition.location), "location.mode", "modo incompatível");
  const { state, batch, rewards } = advanceActivity(checkpoint, definition, input);
  const { endReason, lastEncounter } = batch;
  requireValue((endReason === undefined || endReason === "defeat-limit") && lastEncounter?.input.mode !== "pve-solo",
    "batch", "modo incompatível");
  return {
    ...rewards, checkpoint: writePartyCheckpoint(state, definition),
    members: state.members.map(({ character, resources }) => ({
      characterId: character.id, resources: { ...resources }, level: character.level, experience: batch.experience,
    })),
    ...(endReason === undefined ? {} : { endReason }),
    lastEncounter: lastEncounter === null ? null : { ...lastEncounter, input: lastEncounter.input },
    ...(definition.location.mode === "dungeon" ? {
      clears: batch.clears,
      dungeonRuns: [batch.lastCompletedDungeonRun, batch.dungeonRun].filter((run) => run !== undefined),
      ...(batch.dungeonHighestStage === undefined ? {} : { dungeonHighestStage: batch.dungeonHighestStage }),
    } : {}),
  };
}
