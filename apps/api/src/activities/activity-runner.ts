import type { ClassId, CombatResources, PrimaryStats, VersionRef } from "@medieval-rpg/game-types";
import { ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";

export interface ActivityStack {
  readonly itemId: string;
  readonly quantity: bigint;
}

export interface ActivityCharacter {
  readonly id: string;
  readonly classId: ClassId;
  readonly level: number;
  readonly experience: bigint;
  readonly allocated: PrimaryStats;
  readonly weaponId: string;
  readonly resources: CombatResources | null;
}

const json = z.json();
const quantity = z.bigint().nonnegative().max(9_223_372_036_854_775_807n);
const stacks = z.array(z.strictObject({ itemId: z.string().min(1), quantity: quantity.positive() }))
  .refine((entries) => new Set(entries.map(({ itemId }) => itemId)).size === entries.length);

const batchResult = z.strictObject({
  checkpoint: json,
  resources: z.strictObject({ hp: z.int().nonnegative(), mp: z.int().nonnegative() }),
  experience: quantity,
  gold: quantity,
  loot: stacks,
  equipmentGrants: z.array(z.string().min(1)),
  consumed: stacks,
});

export type ActivityBatchResult = z.infer<typeof batchResult>;
export type ActivityCheckpoint = z.infer<typeof json>;

export interface ActivityRunner {
  readonly id: string;
  readonly versions: VersionRef;
  start(input: { character: ActivityCharacter; seed: string; reserved: readonly ActivityStack[] }): ActivityCheckpoint;
  advance(input: {
    checkpoint: unknown;
    seed: string;
    fromMs: number;
    toMs: number;
    closing: boolean;
    reserved: readonly ActivityStack[];
  }): ActivityBatchResult;
}

export function simulationFailure() {
  return new ServiceUnavailableException("Não foi possível processar a atividade. Tente novamente.");
}

export function startRunner(runner: ActivityRunner, input: Parameters<ActivityRunner["start"]>[0]) {
  try {
    return json.parse(runner.start(input));
  } catch {
    throw simulationFailure();
  }
}

export function advanceRunner(runner: ActivityRunner, input: Parameters<ActivityRunner["advance"]>[0]) {
  try {
    return batchResult.parse(runner.advance(input));
  } catch {
    throw simulationFailure();
  }
}
