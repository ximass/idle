import { z } from "zod";
import { combatPosition, replayBarrier, replayCast, replayCombatant, replayEvent, trioFormation } from "./activities.js";
import { classId } from "./characters.js";

/** Formação única de arena da conta; as habilidades vêm da build PvP de cada personagem. */
export const arenaFormation = trioFormation;

export const arenaConfigurationRequest = z.strictObject({
  formation: arenaFormation,
  /** Revisão conhecida pelo cliente; zero quando a conta ainda não tem formação. */
  revision: z.int().nonnegative(),
});

export const arenaConfiguration = z.object({
  formation: z.object({ front: z.uuidv7(), middle: z.uuidv7(), rear: z.uuidv7() }),
  revision: z.int().positive(),
});

const referenceComposition = z.strictObject({ front: classId, middle: classId, rear: classId })
  .refine((composition) => new Set(Object.values(composition)).size === 3, "Escolha três classes diferentes.");

/** Adversário de treinamento: trio de referência do conteúdo, não um jogador. */
export const trainingOpponent = z.strictObject({
  kind: z.literal("reference"),
  composition: referenceComposition,
  level: z.int().positive(),
});

/** A chave idempotente segue no cabeçalho `idempotency-key`, como nas demais mutações. */
export const startTrainingRequest = z.strictObject({ opponent: trainingOpponent });

export const arenaOverview = z.object({
  configuration: arenaConfiguration.nullable(),
  rules: z.object({
    version: z.string(),
    maxDurationMs: z.int().positive(),
    trainingIntervalMs: z.int().nonnegative(),
    historyLimit: z.int().positive(),
    referenceLevels: z.object({ min: z.int().positive(), max: z.int().positive() }),
  }),
  /** Espera restante, pelo relógio do servidor, até o próximo treino; zero quando já liberado. */
  trainingAvailableInMs: z.int().nonnegative(),
});

const matchOutcome = z.enum(["victory", "defeat", "draw"]);

export const trainingMatch = z.object({
  id: z.uuidv7(),
  createdAt: z.iso.datetime(),
  rulesVersion: z.string(),
  opponent: trainingOpponent,
  formation: z.object({ front: z.uuidv7(), middle: z.uuidv7(), rear: z.uuidv7() }),
  outcome: matchOutcome,
  durationMs: z.int().nonnegative(),
});

export const trainingMatchList = z.array(trainingMatch);

/** Eventos confirmados pelo servidor; sem semente, condições ou prioridades. */
export const trainingReplay = trainingMatch.extend({
  combatants: z.array(replayCombatant.extend({ position: combatPosition })),
  events: z.array(replayEvent),
  casts: z.array(replayCast).optional(),
  barriers: z.array(replayBarrier).optional(),
});

export type ArenaConfigurationRequest = z.input<typeof arenaConfigurationRequest>;
export type ArenaOverview = z.infer<typeof arenaOverview>;
export type TrainingOpponent = z.infer<typeof trainingOpponent>;
export type StartTrainingRequest = z.input<typeof startTrainingRequest>;
export type TrainingMatch = z.infer<typeof trainingMatch>;
export type TrainingReplay = z.infer<typeof trainingReplay>;
