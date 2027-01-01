import type {
  LiveActivityScene, LocationEncounter, ReplayAffliction, ReplayBarrier, ReplayCast, ReplayEvent, ReplayPresence,
} from "@medieval-rpg/contracts";
import {
  autoPotionDungeonRules, autoPotionExpeditionRules, calibratedDungeonRules, calibratedLocations, calibratedWaveExpeditionRules, classGearContent, classGearDungeonRules, classGearExpeditionRules, classGearRules, continuousExpeditionRules, eldoriaLocations,
  eldoriaOutskirts, expeditionActivityRules, fangDen, fangDenClassGear, fangDenGear, fangDenRooms, greenFields, greenFieldsGear, greenFieldsParty, mvpAlphaActivityRules, mvpAlphaContent, mvpAlphaPartyRules, mvpAlphaRules,
  mvpCombatActivityRules, mvpCombatContent, mvpCombatRules,
  mvpDungeonActivityRules, mvpDungeonContent, mvpDungeonEntryRules, mvpDungeonPacingRules, mvpDungeonRecoveryRules, mvpDungeonRules, mvpDungeonRunResetRules,
  mvpExpeditionActivityRules, mvpExpeditionContent, mvpExpeditionPacingRules, mvpExpeditionRules,
  mvpGearActivityRules, mvpGearContent, mvpGearDungeonActivityRules, mvpGearRules, mvpSkillCatalog, waveCombatRules, waveExpeditionRules,
  hollowOakClearing, mistHollow, soloReferenceActivityRules, soloReferenceContent, soloReferenceRules,
  verticalSliceActivityRules, verticalSliceContent, verticalSliceRules, whisperingThicket, worldContent, worldExpeditionRules, worldRules,
  unifiedContent, unifiedDungeonRules, unifiedExpeditionRules, unifiedRules, unifiedWaveCombatRules, unifiedWaveRules,
  rebalancedContent, rebalancedDungeonRules, rebalancedExpeditionRules, rebalancedRules, rebalancedWaveCombatRules, rebalancedWaveRules,
  pacedContent, pacedExpeditionRules, pacedLocationIds, pacedRules, pacedWaveCombatRules, wavePaces,
} from "@medieval-rpg/game-content";
import {
  advanceCombat, advancePveActivity, advancePveParty, type PveActivityDefinition, simulate, startPveActivity, startPveParty, validatePveActivityDefinition,
} from "@medieval-rpg/game-engine";
import {
  type ActivityDrop, BPS_SCALE, type CombatTraceEvent, type LocationDefinition, type MonsterId, type MonsterSnapshot, PVE_ACTIVITY_SCHEMA_VERSION, type PveDungeonRunWitness, type PveEncounterRecord, type PveSoloInput, type PveTrioInput,
} from "@medieval-rpg/game-types";
import { z } from "zod";
import type { ActivityRunner, ActivityStack, EncounterRecord, PartyActivityRunner, SoloActivityRunner } from "./activity-runner.js";
import { isWatchedFinisher } from "./activity-runner.js";
import { readEncounterInput } from "./pve-encounter-input.js";
import { monsterCategory } from "./world-content.js";

type EncounterInput = PveSoloInput | PveTrioInput;
const skills = new Map(mvpSkillCatalog.skills.map((skill) => [skill.id, skill]));

function visualAffliction({ effect, skillId }: Extract<CombatTraceEvent, { kind: "status" }>): ReplayAffliction["effect"] | undefined {
  if (effect === "control" && (skillId === "ice-prison" || skillId === "blizzard")) return "freeze";
  if (effect !== "periodic") return undefined;
  if (skillId === "fireball" || skillId === "meteor") return "burn";
  if (skillId === "poisoned-blade" || skillId === "epidemic" || skillId === "weaver-web") return "poison";
}

const completedEncounterWindowMs = 800;

export function publicTrace(trace: readonly CombatTraceEvent[] = []) {
  const events: ReplayEvent[] = [];
  const casts: ReplayCast[] = [];
  const barriers: ReplayBarrier[] = [];
  const afflictions: ReplayAffliction[] = [];
  const stacks = new Map<string, number>();
  for (const event of trace) {
    switch (event.kind) {
      case "basic-attack":
      case "skill-damage":
        events.push({
          kind: "attack", atMs: event.atMs, sourceId: event.attackerId, targetId: event.targetId,
          hit: event.hit, critical: event.critical, blocked: event.blocked, damage: event.effectiveDamage,
          ...(event.absorbedDamage ? { absorbedDamage: event.absorbedDamage } : {}),
          ...(event.kind === "skill-damage" ? { skillId: event.skillId } : {}),
        });
        break;
      case "skill":
        if (event.stage !== "trigger") {
          const skill = skills.get(event.skillId);
          casts.push({
            atMs: event.atMs, sourceId: event.actorId, targetId: event.targetId, skillId: event.skillId, stage: event.stage,
            ...(skill ? { name: skill.name } : {}),
          });
        }
        break;
      case "status": {
        if (event.change === "resisted") break;
        if (event.effect === "barrier") {
          const { atMs, sourceId, targetId, skillId, change } = event;
          barriers.push({ atMs, sourceId, targetId, skillId, change });
          break;
        }
        const effect = visualAffliction(event);
        if (!effect) break;
        const key = `${effect}:${event.targetId}`;
        const before = stacks.get(key) ?? 0;
        const after = Math.max(0, before + (event.change === "applied" ? 1 : -1));
        stacks.set(key, after);
        if ((before > 0) !== (after > 0)) {
          afflictions.push({ atMs: event.atMs, targetId: event.targetId, effect, active: after > 0 });
        }
        break;
      }
      case "heal":
        events.push({ kind: "heal", atMs: event.atMs, sourceId: event.sourceId, targetId: event.targetId, amount: event.effectiveHealing });
        break;
      case "potion":
        events.push({ kind: "heal", atMs: event.atMs, sourceId: event.targetId, targetId: event.targetId, amount: event.effectiveHealing });
        break;
      case "knockout":
        events.push({ kind: "knockout", atMs: event.atMs, combatantId: event.combatantId });
        break;
    }
  }
  return { events, ...(casts.length > 0 ? { casts } : {}), ...(barriers.length > 0 ? { barriers } : {}),
    ...(afflictions.length > 0 ? { afflictions } : {}) };
}

/** Reproduz o encontro gravado e confere duração e desfecho antes de expor os eventos. */
function replayEncounter(definition: PveActivityDefinition, input: EncounterInput, record: Pick<EncounterRecord, "durationMs" | "outcome" | "stageIndex">) {
  const result = simulate(input, definition.combatRules, definition.content, { trace: true });
  if (result.status !== "completed") throw new Error("Replay sem resultado.");
  const outcome = result.outcome.kind === "draw" ? "draw" : result.outcome.winner === "players" ? "victory" : "defeat";
  if (result.durationMs !== record.durationMs || outcome !== record.outcome) throw new Error("Replay divergente.");
  const { location } = definition;
  const cleared = location.mode === "dungeon" && outcome === "victory" && record.stageIndex === location.stages.length;
  return { ...publicEncounter(input, result.trace), ...(cleared ? { dungeonCleared: true as const } : {}) };
}

/**
 * Projeção de um combate até o ponto do trace. Em trechos de ondas, só entram os inimigos que já surgiram, em ordem de
 * surgimento; a composição das próximas ondas é entrada privada e não sai do servidor (D-346).
 */
function publicEncounter(input: EncounterInput, trace: readonly CombatTraceEvent[] = []) {
  const plan = input.waves;
  if (plan === undefined) return { combatants: publicCombatants(input, input.enemies), ...publicTrace(trace) };
  const spawned = new Map<string, ReplayPresence>();
  for (const event of trace) {
    if (event.kind !== "presence") continue;
    const { change, atMs, combatantId, wave } = event;
    // A chegada é certa desde o surgimento; o engajamento depende de uma vaga e só aparece quando acontece.
    if (change === "spawn") spawned.set(combatantId, { combatantId, wave, spawnAtMs: atMs, arriveAtMs: atMs + plan.approachMs });
    const entry = spawned.get(combatantId);
    if (change === "engage" && entry !== undefined) entry.engageAtMs = atMs;
  }
  const enemies = new Map(input.enemies.map((enemy) => [enemy.id, enemy]));
  return {
    combatants: publicCombatants(input, [...spawned.keys()].flatMap((id) => enemies.get(id) ?? [])),
    ...publicTrace(trace),
    waves: { total: plan.waves.length, presence: [...spawned.values()] },
  };
}

function publicCombatants(input: EncounterInput, enemies: readonly MonsterSnapshot[]) {
  return [
    ...input.players.map((player) => ({ ...player, side: "player" as const })),
    ...enemies.map((enemy) => ({ ...enemy, side: "enemy" as const })),
  ].map((entry) => ({
    id: entry.id, side: entry.side,
    ...(input.mode === "pve-trio" ? { position: entry.position } : {}),
    classId: entry.kind === "character" ? entry.classId : null,
    monsterId: entry.kind === "monster" ? entry.monsterId : null,
    level: entry.level, maxHp: entry.secondaryStats.maxHp, maxMp: entry.secondaryStats.maxMp,
    hp: entry.resources.hp, mp: entry.resources.mp,
  }));
}

const sceneCheckpoint = z.object({
  processedMs: z.int().nonnegative(),
  stageIndex: z.int().nonnegative().optional(),
  phase: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("ready") }),
    z.object({ kind: z.literal("ended") }),
    z.object({ kind: z.enum(["recovering", "party-recovering", "searching"]), untilMs: z.int().nonnegative() }),
    z.object({
      kind: z.literal("fighting"), startedAtMs: z.int().nonnegative(), encounterIndex: z.int().nonnegative(),
      monsterId: z.string(), combat: z.object({ initialInput: z.unknown() }),
    }),
  ]),
});

function observeEncounter(
  definition: PveActivityDefinition, checkpoint: unknown, toMs: number, reserved: readonly ActivityStack[], watchingEncounter?: number,
): LiveActivityScene {
  const { processedMs } = position.parse(checkpoint);
  const { location } = definition;
  const advance = location.mode === "solo" ? advancePveActivity : advancePveParty;
  const batch = toMs > processedMs ? advance(checkpoint, definition, { untilMs: toMs, closing: false, reserved }) : null;
  const { phase, stageIndex } = sceneCheckpoint.parse(batch?.checkpoint ?? checkpoint);
  const stage = (index: number | undefined) =>
    location.mode !== "dungeon" || index === undefined ? {} : { stage: { index, total: location.stages.length + 1 } };
  // Deixa o golpe final visível por uma atualização antes de passar à busca ou ao descanso.
  const last = batch?.lastEncounter;
  // Na expedição contínua, N+1 já está em fighting no mesmo instante em que N termina.
  // Entregue o fim confirmado de N apenas a quem estava vendo N, sem atrasar o motor ou a entrada de outra aba.
  if (last && ((location.mode === "solo" && isWatchedFinisher(last, toMs, watchingEncounter))
    || (toMs - (last.startedAtMs + last.durationMs) < completedEncounterWindowMs && phase.kind !== "fighting"))) {
    const { input, encounterIndex, monsterId, startedAtMs, durationMs } = last;
    return { phase: "combat", encounter: { encounterIndex, monsterId, startedAtMs, durationMs, completed: true,
      ...replayEncounter(definition, input, last) }, ...stage(last.stageIndex) };
  }
  if (phase.kind === "ended") return { phase: "finished" };
  if (phase.kind !== "fighting") {
    if (phase.kind === "ready") return { phase: "searching", remainingMs: 0, ...stage(stageIndex) };
    return { phase: phase.kind === "party-recovering" ? "recovering" : phase.kind, remainingMs: Math.max(0, phase.untilMs - toMs),
      ...stage(stageIndex) };
  }
  const input = readEncounterInput(phase.combat.initialInput);
  const durationMs = toMs - phase.startedAtMs;
  const result = advanceCombat(input, definition.combatRules, definition.content, durationMs, {
    trace: true, deferTimeoutAtCutoff: definition.rules.termination !== undefined,
  });
  if (result.status !== "in-progress") throw new Error("Encontro divergente.");
  return { phase: "combat", encounter: { encounterIndex: phase.encounterIndex, monsterId: phase.monsterId,
    startedAtMs: phase.startedAtMs, durationMs, ...publicEncounter(input, result.trace) },
    ...stage(stageIndex) };
}

const position = z.looseObject({ seed: z.string(), processedMs: z.int().nonnegative() });

type RunnerAdvance = ActivityRunner["advance"];

function serializableEncounter(record: PveEncounterRecord<EncounterInput>): EncounterRecord {
  return { ...record, input: z.json().parse({
    ...record.input,
    consumables: record.input.consumables.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() })),
  }) };
}

function runnerAdvance<Batch extends {
  endedAtMs: number | null;
  lastEncounter: PveEncounterRecord<EncounterInput> | null;
  dungeonRuns?: readonly PveDungeonRunWitness[];
}>(
  definition: PveActivityDefinition,
  advance: (checkpoint: unknown, definition: PveActivityDefinition, input: Parameters<typeof advancePveActivity>[2]) => Batch,
) {
  return ({ checkpoint, seed, fromMs, toMs, closing, reserved }: Parameters<RunnerAdvance>[0]) => {
    const saved = position.parse(checkpoint);
    if (saved.seed !== seed || saved.processedMs !== fromMs) throw new Error("Checkpoint fora da posição liquidada.");
    const { endedAtMs, lastEncounter, dungeonRuns, ...batch } = advance(checkpoint, definition, { untilMs: toMs, closing, reserved });
    return {
      ...batch, ...(endedAtMs === null ? {} : { endedAtMs }),
      lastEncounter: lastEncounter === null ? null : serializableEncounter(lastEncounter),
      ...(dungeonRuns === undefined ? {} : { dungeonRuns: dungeonRuns.map(({ firstFall, completedStages, ...run }) =>
        ({ ...run, completedStages: [...completedStages], ...(firstFall === undefined ? {} : { firstFall: serializableEncounter(firstFall) }) })) }),
    };
  };
}

/** Projeção pública dos encontros da versão em uso; a parcela de cada encontro é truncada em BPS. */
export function describeEncounters({ location, content }: PveActivityDefinition): LocationEncounter[] {
  const monster = (id: MonsterId) => {
    const definition = content.monsters.find((candidate) => candidate.id === id);
    if (definition === undefined) throw new Error(`Monstro ausente do catálogo: ${id}.`);
    return { id, level: definition.level };
  };
  const drops = (entries: readonly ActivityDrop[]) => entries.map((drop) => drop.kind === "stack"
    ? { kind: drop.kind, itemId: drop.itemId, chanceBps: drop.chanceBps, quantity: drop.quantity }
    : { kind: drop.kind, itemId: drop.definitionId, chanceBps: drop.chanceBps, quantity: 1 });
  const category = (monsterId: MonsterId) => {
    const found = monsterCategory(monsterId);
    return found === undefined ? {} : { category: found };
  };
  const duration = (maxDurationMs: number | undefined) => maxDurationMs === undefined ? {} : { maxDurationMs };
  if (location.mode === "dungeon") {
    return [...location.stages, location.boss].map((stage, index) => ({
      stage: index + 1,
      ...(stage === location.boss ? { boss: true as const } : {}),
      ...category(stage.monsterId),
      ...duration(stage.maxDurationMs),
      chanceBps: BPS_SCALE,
      ...(stage.room === undefined
        ? { monsters: [stage.monsterId, ...stage.allies].map(monster) }
        : { monsters: stage.room.waves.flat().map((enemy) => monster(enemy.monsterId)), waves: stage.room.waves.length }),
      experience: 0,
      gold: { ...stage.gold },
      drops: drops(stage.drops),
    }));
  }
  const totalWeight = location.encounters.reduce((sum, { weight }) => sum + weight, 0);
  return location.encounters.map((encounter) => ({
    chanceBps: Math.floor((encounter.weight * BPS_SCALE) / totalWeight),
    ...category(encounter.monsterId),
    ...duration(encounter.maxDurationMs),
    monsters: [encounter.monsterId, ...(encounter.allies ?? [])].map(monster),
    experience: encounter.experience,
    gold: { ...encounter.gold },
    drops: drops(encounter.drops),
  }));
}

function createRunnerBase(definition: PveActivityDefinition) {
  validatePveActivityDefinition(definition);
  const { location, rules, combatRules } = definition;
  // O ritmo faz parte da versão das regras de ondas, e portanto do identificador gravado na atividade.
  const pace = location.mode === "solo" && rules.waves !== undefined
    ? wavePaces.find((candidate) => rules.version.endsWith(`-${candidate}`))
    : undefined;
  return {
    id: `pve-${location.mode}:${location.id}:${rules.version}`,
    versions: { ...combatRules.versions, schemaVersion: PVE_ACTIVITY_SCHEMA_VERSION },
    continuous: rules.termination === "death-or-supplies",
    ...(rules.characterSkills ? { characterSkills: true as const } : {}),
    ...(pace === undefined ? {} : { pace }),
    locationId: location.id,
    minimumLevel: location.minimumLevel,
    ...(location.mode === "dungeon" ? { dungeonStages: location.stages.length + 1 } : {}),
    reservableItems: [rules.potion.itemId],
    ...(rules.potion.duringCombat ? { potionThresholdPercent: (rules.potion.hpBelowBps * 100) / BPS_SCALE } : {}),
    encounters: describeEncounters(definition),
    observe: (checkpoint: unknown, toMs: number, reserved: readonly ActivityStack[], watchingEncounter?: number) =>
      observeEncounter(definition, checkpoint, toMs, reserved, watchingEncounter),
    replay: (record: EncounterRecord) => replayEncounter(definition, readEncounterInput(record.input), record),
  };
}

/** Executor PvE solo de uma localidade, identificado pela localidade e pela versão das regras. */
export function createPveRunner(definition: PveActivityDefinition): SoloActivityRunner {
  return {
    ...createRunnerBase(definition),
    advance: runnerAdvance(definition, advancePveActivity),
    start: (input) => startPveActivity(input, definition),
  };
}

/** Executor PvE em trio: Campos Verdes da M3.03 ou dungeon (D-290). */
export function createPartyRunner(definition: PveActivityDefinition): PartyActivityRunner {
  return {
    ...createRunnerBase(definition),
    advance: runnerAdvance(definition, advancePveParty),
    mode: "trio",
    start: (input) => startPveParty(input, definition),
  };
}

/** M3.03: liquida e reproduz trios existentes; D-290 encerra novos inícios fora de dungeons. */
export const greenFieldsPartyRunner: PartyActivityRunner = {
  ...createPartyRunner({ rules: mvpAlphaPartyRules, location: greenFieldsParty, combatRules: mvpAlphaRules, content: mvpAlphaContent }),
  retired: true,
};

/** M3.04: liquida e reproduz runs da primeira versão do Covil das Presas. */
export const fangDenRunner: PartyActivityRunner = {
  ...createPartyRunner({
    rules: mvpDungeonActivityRules, location: fangDen, combatRules: mvpDungeonRules, content: mvpDungeonContent,
  }),
  retired: true,
};

/** Covil das Presas com os drops e as armas do patamar inicial de equipamentos. */
export const fangDenGearRunner = createPartyRunner({
  rules: mvpGearDungeonActivityRules, location: fangDenGear, combatRules: mvpGearRules, content: mvpGearContent,
});

export const greenFieldsRunner = createPveRunner({
  rules: verticalSliceActivityRules,
  location: greenFields,
  combatRules: verticalSliceRules,
  content: verticalSliceContent,
});

export const greenFieldsExpeditionRunner = createPveRunner({
  rules: expeditionActivityRules,
  location: greenFields,
  combatRules: verticalSliceRules,
  content: verticalSliceContent,
});

export const greenFieldsSkillExpeditionRunner = createPveRunner({
  rules: mvpExpeditionActivityRules,
  location: greenFields,
  combatRules: mvpExpeditionRules,
  content: mvpExpeditionContent,
});

export const greenFieldsSoloReferenceRunner = createPveRunner({
  rules: soloReferenceActivityRules,
  location: greenFields,
  combatRules: soloReferenceRules,
  content: soloReferenceContent,
});

export const greenFieldsMvpCombatRunner = createPveRunner({
  rules: mvpCombatActivityRules,
  location: greenFields,
  combatRules: mvpCombatRules,
  content: mvpCombatContent,
});

export const greenFieldsMvpAlphaRunner = createPveRunner({
  rules: mvpAlphaActivityRules,
  location: greenFields,
  combatRules: mvpAlphaRules,
  content: mvpAlphaContent,
});

/** Campos Verdes com os drops e as armas do patamar inicial de equipamentos. */
export const greenFieldsGearRunner = createPveRunner({
  rules: mvpGearActivityRules,
  location: greenFieldsGear,
  combatRules: mvpGearRules,
  content: mvpGearContent,
});

export const greenFieldsSoloRunner = createPveRunner({
  rules: mvpExpeditionPacingRules, location: greenFieldsGear, combatRules: mvpGearRules, content: mvpGearContent,
});

export const fangDenNormalRunner = createPartyRunner({
  rules: mvpDungeonPacingRules, location: fangDenGear, combatRules: mvpGearRules, content: mvpGearContent,
});

export const fangDenRecoveryRunner = createPartyRunner({
  rules: mvpDungeonRecoveryRules, location: fangDenGear, combatRules: mvpGearRules, content: mvpGearContent,
});

export const fangDenRunResetRunner: PartyActivityRunner = {
  ...createPartyRunner({ rules: mvpDungeonRunResetRules, location: fangDenGear, combatRules: mvpGearRules, content: mvpGearContent }),
  retired: true,
};

export const fangDenEntryRunner = createPartyRunner({
  rules: mvpDungeonEntryRules, location: fangDenGear, combatRules: mvpGearRules, content: mvpGearContent,
});

/** M4.06: Campos Verdes com as armas de classe e o Machado de ferro revisado; os drops não mudam. */
export const greenFieldsClassGearRunner = createPveRunner({
  rules: classGearExpeditionRules, location: greenFieldsGear, combatRules: classGearRules, content: classGearContent,
});

/** M4.06: Covil das Presas com as armaduras e as armas de classe. */
export const fangDenClassGearRunner = createPartyRunner({
  rules: classGearDungeonRules, location: fangDenClassGear, combatRules: classGearRules, content: classGearContent,
});

/**
 * M4.06.c: uma expedição solo por localidade do Bosque de Eldoria, com o conteúdo de combate `.13` (superconjunto do
 * `.12`: monstros, habilidades e armas anteriores seguem iguais) e as regras `.11`. Campos Verdes e o Covil das Presas não
 * ganham executor novo: o conteúdo deles não mudou e continuam nos executores `classGear`.
 */
const worldRunner = (location: LocationDefinition, rules = worldExpeditionRules) =>
  createPveRunner({ rules, location, combatRules: worldRules, content: worldContent });

export const eldoriaOutskirtsRunner = worldRunner(eldoriaOutskirts);
export const whisperingThicketRunner = worldRunner(whisperingThicket);
export const mistHollowRunner = worldRunner(mistHollow);
export const hollowOakClearingRunner = worldRunner(hollowOakClearing);

export const continuousExpeditionRunners: readonly SoloActivityRunner[] = [
  createPveRunner({ rules: continuousExpeditionRules, location: greenFieldsGear, combatRules: classGearRules, content: classGearContent }),
  ...eldoriaLocations.map((location) => worldRunner(location, continuousExpeditionRules)),
];

export const autoPotionExpeditionRunners: readonly SoloActivityRunner[] = [
  createPveRunner({ rules: autoPotionExpeditionRules, location: greenFieldsGear, combatRules: classGearRules, content: classGearContent }),
  ...eldoriaLocations.map((location) => worldRunner(location, autoPotionExpeditionRules)),
];

export const autoPotionDungeonRunner = createPartyRunner({
  rules: autoPotionDungeonRules, location: fangDenClassGear, combatRules: classGearRules, content: classGearContent,
});

/**
 * D-346: Campos Verdes em trechos de ondas, no ritmo `normal`, com a mesma localidade e conteúdo do executor anterior.
 * Os outros ritmos existem só no conteúdo e no simulador.
 */
export const greenFieldsWaveRunner = createPveRunner({
  rules: waveExpeditionRules.normal, location: greenFieldsGear, combatRules: waveCombatRules, content: classGearContent,
});

/**
 * Etapa 3e: expedições em ondas nos três ritmos (D-346, D-350), com as armas de D-347 e a recompensa calibrada. O
 * `normal` de cada localidade inicia a atividade quando o ritmo não é informado.
 */
export const historicalPacedRunners = [
  ...pacedLocationIds.flatMap((id) => wavePaces.map((pace) => createPveRunner({
    rules: calibratedWaveExpeditionRules[pace], location: calibratedLocations[id][pace], combatRules: pacedWaveCombatRules,
    content: pacedContent,
  }))),
  createPveRunner({ rules: pacedExpeditionRules, location: hollowOakClearing, combatRules: pacedRules, content: pacedContent }),
  createPartyRunner({ rules: calibratedDungeonRules, location: fangDenRooms, combatRules: pacedWaveCombatRules, content: pacedContent }),
  ...pacedLocationIds.flatMap((id) => wavePaces.map((pace) => createPveRunner({
    rules: unifiedWaveRules(pace), location: calibratedLocations[id][pace], combatRules: unifiedWaveCombatRules,
    content: unifiedContent,
  }))),
  createPveRunner({ rules: unifiedExpeditionRules, location: hollowOakClearing, combatRules: unifiedRules, content: unifiedContent }),
  createPartyRunner({ rules: unifiedDungeonRules, location: fangDenRooms, combatRules: unifiedWaveCombatRules, content: unifiedContent }),
];

/** D-352. Novos inícios usam o dano recalibrado do Clérigo e do Paladino. */
export const pacedExpeditionRunners: readonly SoloActivityRunner[] = pacedLocationIds.flatMap((id) => wavePaces.map((pace) =>
  createPveRunner({
    rules: rebalancedWaveRules(pace), location: calibratedLocations[id][pace], combatRules: rebalancedWaveCombatRules,
    content: rebalancedContent,
  })));

/** Clareira do Carvalho Oco: o chefe segue em combate único, sem ritmo, com as armas de D-347. */
export const pacedHollowOakClearingRunner = createPveRunner({
  rules: rebalancedExpeditionRules, location: hollowOakClearing, combatRules: rebalancedRules, content: rebalancedContent,
});

/** D-349: Covil das Presas em salas de ondas. */
export const fangDenRoomsRunner = createPartyRunner({
  rules: rebalancedDungeonRules, location: fangDenRooms, combatRules: rebalancedWaveCombatRules, content: rebalancedContent,
});
