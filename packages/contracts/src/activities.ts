import { BPS_SCALE } from "@medieval-rpg/game-types";
import { z } from "zod";
import { classId, equipmentSlot } from "./characters.js";
import { decimalString } from "./common.js";
import { equipmentInstance } from "./inventory.js";
import { professionActivityInfo, professionResult } from "./professions.js";

/** Tempo elegível durante uma ausência contínua, em milissegundos. */
export const offlineActivityLimitMs = 43_200_000;

const positiveDecimal = z.string().regex(/^[1-9][0-9]{0,18}$/)
  .refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n);

export const activityStack = z.object({ itemId: z.string(), quantity: decimalString });
export const potionThresholdPercent = z.int().min(1).max(100);

/** Ritmo de uma expedição em ondas (D-350), válido até o fim da atividade. */
export const activityPace = z.enum(["cautious", "normal", "aggressive"]);
export type ActivityPace = z.infer<typeof activityPace>;

export const startActivityRequest = z.strictObject({
  characterId: z.uuidv7(),
  locationId: z.string().min(1).max(64),
  reserved: z.array(z.strictObject({ itemId: z.string().min(1).max(64), quantity: positiveDecimal })).max(16).default([]),
  potionThresholdPercent: potionThresholdPercent.optional(),
  /** Só em localidades que publicam `paces`; ausente equivale a `normal`. */
  pace: activityPace.optional(),
});

export const combatPosition = z.enum(["front", "middle", "rear"]);
export type CombatPosition = z.infer<typeof combatPosition>;

export const trioFormation = z.strictObject({ front: z.uuidv7(), middle: z.uuidv7(), rear: z.uuidv7() })
  .refine((formation) => new Set(Object.values(formation).map((id) => id.toLowerCase())).size === 3,
    "Selecione três personagens diferentes.");

export const startTrioRequest = startActivityRequest.omit({ characterId: true, pace: true }).extend({ formation: trioFormation });
export type TrioFormation = z.infer<typeof trioFormation>;

const chanceBps = z.int().min(0).max(BPS_SCALE);

/** Sorteio independente a cada vitória no encontro ou etapa (seção 13.5). */
export const locationDrop = z.object({
  kind: z.enum(["stack", "equipment"]),
  itemId: z.string(),
  chanceBps,
  quantity: z.int().positive(),
});

/**
 * Encontro público de uma localidade. Nas expedições, `chanceBps` é a parcela de encontros sorteados com esse
 * inimigo (truncada). Nas dungeons, as etapas seguem a ordem fixa (`stage`) e o chefe encerra a run.
 */
export const locationEncounter = z.object({
  stage: z.int().positive().optional(),
  boss: z.literal(true).optional(),
  chanceBps,
  /** Categoria do encontro na taxonomia de mundo (P-14): a do monstro principal. Ausente quando o catálogo não o classifica. */
  category: z.enum(["common", "elite", "boss"]).optional(),
  /** Duração máxima do combate quando o encontro tem limite próprio (chefes); ausente nos demais, que usam o das regras. */
  maxDurationMs: z.int().positive().optional(),
  /** Numa sala de dungeon em ondas, todos os inimigos da sala, na ordem das ondas, com repetições. */
  monsters: z.array(z.object({ id: z.string(), level: z.int().positive() })).min(1).max(32),
  /** Presente nas salas de dungeon em ondas (D-349): quantas ondas a sala tem. */
  waves: z.int().positive().optional(),
  experience: z.int().nonnegative(),
  gold: z.object({ min: z.int().nonnegative(), max: z.int().nonnegative() }),
  drops: z.array(locationDrop),
});

export const location = z.object({
  id: z.string(),
  mode: z.enum(["solo", "trio"]),
  minimumLevel: z.int().positive(),
  reservableItems: z.array(z.string()),
  potionThresholdPercent: potionThresholdPercent.optional(),
  /** Presente nas dungeons em trio (D-290): etapas da run, com o chefe. */
  dungeon: z.object({ stages: z.int().positive() }).optional(),
  /** Ritmos oferecidos, cada um com o nível mínimo do herói; ausente onde não há escolha. */
  paces: z.array(z.object({ id: activityPace, minimumLevel: z.int().positive() })).min(1).optional(),
  encounters: z.array(locationEncounter),
});

export const locationList = z.array(location);

const count = z.int().nonnegative();

const activityEquipmentDetails = equipmentInstance.pick({ slot: true, classes: true, minimumLevel: true, modifiers: true });
const activityEquipmentDrop = z.object({
  definitionId: z.string(),
  definitionVersion: z.string().nullable(),
  rarity: equipmentInstance.shape.rarity.nullable(),
  quantity: z.int().positive(),
  details: activityEquipmentDetails.nullable(),
});

/** Resultado acumulado das liquidações confirmadas pelo servidor. */
export const activityResult = z.object({
  experience: decimalString,
  gold: decimalString,
  loot: z.array(activityStack),
  equipmentGrants: z.array(z.string()),
  equipmentDrops: z.array(activityEquipmentDrop).optional(),
  consumed: z.array(activityStack),
  returned: z.array(activityStack),
  victories: count,
  defeats: count,
  draws: count,
  interrupted: count,
  /** Runs de dungeon concluídas; ausente fora de dungeons. */
  clears: count.optional(),
  /** Maior nível alcançado no período; `null` quando nenhum lote informou nível. */
  level: z.int().positive().nullable(),
  /** Coleta e fabricação: ciclos, unidades, XP profissional e ouro; ausente em atividades de combate. */
  profession: professionResult.optional(),
});

export const activityEndReason = z.enum(["death", "supplies", "offline-limit", "stopped", "time-limit", "defeat-limit", "completed"]);
export type ActivityEndReason = z.infer<typeof activityEndReason>;

/** Tipo da atividade produtiva: expedição solo, dungeon em trio, coleta ou fabricação. */
export const activityKind = z.enum(["expedition", "dungeon", "gathering", "crafting"]);
export type ActivityKind = z.infer<typeof activityKind>;

export const activity = z.object({
  id: z.uuidv7(),
  characterId: z.uuidv7(),
  runnerId: z.string(),
  /** O servidor sempre informa; ausente apenas em respostas anteriores à M4.01. */
  kind: activityKind.optional(),
  /** Localidade de combate; nulo em coleta e fabricação. */
  locationId: z.string().nullable(),
  /** Ritmo da expedição em ondas; ausente em atividades sem ritmo. */
  pace: activityPace.optional(),
  startedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  processedMs: count,
  /**
   * Instante da parada, em ms desde `startedAt`; nulo enquanto nenhuma foi pedida. Com `finishedAt` nulo, é o
   * encerramento agendado (`startedAt` + `stopMs`): a coleta nunca interrompe um ciclo iniciado e segue aberta,
   * "encerrando", até o fim do ciclo atual (ou o prazo de 12 h). A parada das demais atividades é imediata.
   */
  stopMs: count.nullable(),
  finishedAt: z.iso.datetime().nullable(),
  endReason: activityEndReason.nullable().default(null),
  result: activityResult,
  /** Alvo da coleta ou fila de fabricação; presente só em atividades de profissão. */
  profession: professionActivityInfo.optional(),
  party: z.array(z.object({ characterId: z.uuidv7(), position: combatPosition, result: activityResult })).length(3).optional(),
});

export const activityList = z.array(activity);

/** Balanço calculado sobre liquidações confirmadas. Nulo significa que a informação não pôde ser verificada. */
export const dungeonDebrief = z.object({
  totalStages: z.int().positive(),
  furthestStage: z.int().positive().nullable(),
  progressComplete: z.boolean(),
  lastRun: z.object({ stage: z.int().positive(), outcome: z.enum(["victory", "defeat", "draw"]) }).nullable(),
  firstFall: z.object({
    scope: z.enum(["last-run", "last-encounter"]),
    stage: z.int().positive().nullable(),
    characters: z.array(z.object({ id: z.string(), classId: classId.nullable(), position: combatPosition.optional() })).max(3),
  }).nullable(),
  potions: z.object({ reserved: decimalString, used: decimalString }).nullable(),
});
export type DungeonDebrief = z.infer<typeof dungeonDebrief>;

export const offlineReport = z.object({
  since: z.iso.datetime(),
  generatedAt: z.iso.datetime(),
  characters: z.array(activityResult.extend({
    characterId: z.uuidv7(),
    finishedActivities: count,
  })),
  parties: z.array(activityResult.extend({
    activityId: z.uuidv7(),
    locationId: z.string().nullable(),
    finished: z.boolean(),
  })).optional(),
});

export const equipmentAppearance = z.array(z.object({
  slot: equipmentSlot,
  definitionId: z.string().min(1),
  definitionVersion: z.string().min(1),
})).max(equipmentSlot.options.length);

export type EquipmentAppearance = z.infer<typeof equipmentAppearance>;

export const replayCombatant = z.object({
  id: z.string(),
  side: z.enum(["player", "enemy"]),
  position: combatPosition.optional(),
  classId: classId.nullable(),
  monsterId: z.string().nullable(),
  level: z.int().positive(),
  maxHp: z.int().positive(),
  maxMp: z.int().nonnegative(),
  hp: z.int().nonnegative(),
  mp: z.int().nonnegative(),
  equipmentAppearance: equipmentAppearance.optional(),
});

export const replayEvent = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("attack"),
    atMs: count,
    sourceId: z.string(),
    targetId: z.string(),
    hit: z.boolean(),
    critical: z.boolean(),
    blocked: z.boolean(),
    absorbedDamage: count.optional(),
    damage: count,
    skillId: z.string().min(1).optional(),
  }),
  z.object({ kind: z.literal("heal"), atMs: count, sourceId: z.string(), targetId: z.string(), amount: count }),
  z.object({ kind: z.literal("knockout"), atMs: count, combatantId: z.string() }),
]);

export const replayBarrier = z.object({
  atMs: count,
  sourceId: z.string(),
  targetId: z.string(),
  skillId: z.string(),
  change: z.enum(["applied", "expired", "dispelled", "replaced", "depleted"]),
});

/** Só transições visuais confirmadas. A última remoção encerra o efeito no alvo. */
export const replayAffliction = z.object({
  atMs: count,
  targetId: z.string(),
  effect: z.enum(["poison", "burn", "freeze"]),
  active: z.boolean(),
});

export const replayCast = z.object({
  atMs: count,
  sourceId: z.string(),
  targetId: z.string(),
  skillId: z.string().min(1),
  name: z.string().min(1).optional(),
  stage: z.enum(["start", "complete", "fizzle", "interrupted"]),
  ultimate: z.literal(true).optional(),
});

/** Presença de um inimigo que já surgiu num trecho de ondas (D-346), no relógio do encontro. */
export const replayPresence = z.object({
  combatantId: z.string(),
  /** Onda do inimigo, a partir de zero. */
  wave: count,
  spawnAtMs: count,
  /** Conhecido desde o surgimento; pode estar à frente do relógio da cena. */
  arriveAtMs: count,
  /** Ausente enquanto o inimigo se aproxima ou espera uma vaga de ataque. */
  engageAtMs: count.optional(),
});

/** Eventos confirmados de um encontro, reproduzidos pelo servidor; o cliente não recalcula o resultado. */
export const encounterScene = z.object({
  encounterIndex: count,
  monsterId: z.string(),
  startedAtMs: count,
  durationMs: count,
  combatants: z.array(replayCombatant),
  events: z.array(replayEvent),
  casts: z.array(replayCast).optional(),
  barriers: z.array(replayBarrier).optional(),
  afflictions: z.array(replayAffliction).optional(),
  dungeonCleared: z.literal(true).optional(),
  completed: z.literal(true).optional(),
  /**
   * Somente em trechos de ondas. `combatants` e `presence` trazem só quem já surgiu, em ordem de surgimento;
   * `total` conta as ondas do trecho, sem revelar a composição das próximas.
   */
  waves: z.object({ total: z.int().positive(), presence: z.array(replayPresence) }).optional(),
});

export const encounterReplay = encounterScene.extend({
  activityId: z.uuidv7(),
  outcome: z.enum(["victory", "defeat", "draw"]),
});

/** Janela visual confirmada até o relógio do servidor, sem entrada privada nem eventos futuros. */
/** Etapa da run de dungeon: a do combate ou a próxima a enfrentar. Base zero; o chefe é a última. */
const dungeonStage = z.object({ index: count, total: z.int().positive() });

export const liveActivityScene = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("combat"), encounter: encounterScene, stage: dungeonStage.optional() }),
  z.object({
    phase: z.enum(["searching", "recovering"]), remainingMs: count, equipmentAppearance: equipmentAppearance.optional(),
    stage: dungeonStage.optional(),
  }),
  z.object({ phase: z.literal("finished") }),
]);

export type LiveActivityScene = z.infer<typeof liveActivityScene>;
export type EncounterScene = z.infer<typeof encounterScene>;
export type StartActivityRequest = z.input<typeof startActivityRequest>;
export type Location = z.infer<typeof location>;
export type LocationEncounter = z.infer<typeof locationEncounter>;
export type ActivityResult = z.infer<typeof activityResult>;
export type Activity = z.infer<typeof activity>;
export type OfflineReport = z.infer<typeof offlineReport>;
export type ReplayCombatant = z.infer<typeof replayCombatant>;
export type ReplayEvent = z.infer<typeof replayEvent>;
export type ReplayAffliction = z.infer<typeof replayAffliction>;
export type ReplayBarrier = z.infer<typeof replayBarrier>;
export type ReplayCast = z.infer<typeof replayCast>;
export type ReplayPresence = z.infer<typeof replayPresence>;
export type EncounterReplay = z.infer<typeof encounterReplay>;
