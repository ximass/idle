import { z } from "zod";
import { classId, equipmentSlot } from "./characters.js";
import { decimalString } from "./common.js";

/** Tempo elegível durante uma ausência contínua, em milissegundos. */
export const offlineActivityLimitMs = 43_200_000;

const positiveDecimal = z.string().regex(/^[1-9][0-9]{0,18}$/)
  .refine((value) => BigInt(value) <= 9_223_372_036_854_775_807n);

export const activityStack = z.object({ itemId: z.string(), quantity: decimalString });

export const startActivityRequest = z.strictObject({
  characterId: z.uuidv7(),
  locationId: z.string().min(1).max(64),
  reserved: z.array(z.strictObject({ itemId: z.string().min(1).max(64), quantity: positiveDecimal })).max(16).default([]),
});

export const combatPosition = z.enum(["front", "middle", "rear"]);
export type CombatPosition = z.infer<typeof combatPosition>;

const trioFormation = z.strictObject({ front: z.uuidv7(), middle: z.uuidv7(), rear: z.uuidv7() })
  .refine((formation) => new Set(Object.values(formation).map((id) => id.toLowerCase())).size === 3,
    "Selecione três personagens diferentes.");

export const startTrioRequest = startActivityRequest.omit({ characterId: true }).extend({ formation: trioFormation });
export type TrioFormation = z.infer<typeof trioFormation>;

export const location = z.object({
  id: z.string(),
  mode: z.enum(["solo", "trio"]),
  minimumLevel: z.int().positive(),
  reservableItems: z.array(z.string()),
});

export const locationList = z.array(location);

const count = z.int().nonnegative();

/** Resultado acumulado das liquidações confirmadas pelo servidor. */
export const activityResult = z.object({
  experience: decimalString,
  gold: decimalString,
  loot: z.array(activityStack),
  equipmentGrants: z.array(z.string()),
  consumed: z.array(activityStack),
  returned: z.array(activityStack),
  victories: count,
  defeats: count,
  draws: count,
  interrupted: count,
  /** Maior nível alcançado no período; `null` quando nenhum lote informou nível. */
  level: z.int().positive().nullable(),
});

export const activityEndReason = z.enum(["death", "supplies", "offline-limit", "stopped", "time-limit", "defeat-limit"]);
export type ActivityEndReason = z.infer<typeof activityEndReason>;

export const activity = z.object({
  id: z.uuidv7(),
  characterId: z.uuidv7(),
  runnerId: z.string(),
  locationId: z.string().nullable(),
  startedAt: z.iso.datetime(),
  expiresAt: z.iso.datetime().nullable(),
  processedMs: count,
  stopMs: count.nullable(),
  finishedAt: z.iso.datetime().nullable(),
  endReason: activityEndReason.nullable().default(null),
  result: activityResult,
  party: z.array(z.object({ characterId: z.uuidv7(), position: combatPosition, result: activityResult })).length(3).optional(),
});

export const activityList = z.array(activity);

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
    damage: count,
    skillId: z.string().min(1).optional(),
  }),
  z.object({ kind: z.literal("heal"), atMs: count, sourceId: z.string(), targetId: z.string(), amount: count }),
  z.object({ kind: z.literal("knockout"), atMs: count, combatantId: z.string() }),
]);

const replayCast = z.object({
  atMs: count,
  sourceId: z.string(),
  targetId: z.string(),
  skillId: z.string().min(1),
  stage: z.enum(["start", "complete", "fizzle", "interrupted"]),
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
});

export const encounterReplay = encounterScene.extend({
  activityId: z.uuidv7(),
  outcome: z.enum(["victory", "defeat", "draw"]),
});

/** Janela visual confirmada até o relógio do servidor, sem entrada privada nem eventos futuros. */
export const liveActivityScene = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("combat"), encounter: encounterScene }),
  z.object({ phase: z.enum(["searching", "recovering"]), remainingMs: count, equipmentAppearance: equipmentAppearance.optional() }),
  z.object({ phase: z.literal("finished") }),
]);

export type LiveActivityScene = z.infer<typeof liveActivityScene>;
export type EncounterScene = z.infer<typeof encounterScene>;
export type StartActivityRequest = z.input<typeof startActivityRequest>;
export type Location = z.infer<typeof location>;
export type ActivityResult = z.infer<typeof activityResult>;
export type Activity = z.infer<typeof activity>;
export type OfflineReport = z.infer<typeof offlineReport>;
export type ReplayCombatant = z.infer<typeof replayCombatant>;
export type ReplayEvent = z.infer<typeof replayEvent>;
export type ReplayCast = z.infer<typeof replayCast>;
export type EncounterReplay = z.infer<typeof encounterReplay>;
