import type { LiveActivityScene } from "@medieval-rpg/contracts";
import type { ClassId, CombatResources, PrimaryStats, StatModifier, VersionRef } from "@medieval-rpg/game-types";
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
  readonly modifiers: readonly StatModifier[];
  readonly resources: CombatResources | null;
}

const json = z.json();
const quantity = z.bigint().nonnegative().max(9_223_372_036_854_775_807n);
const stacks = z.array(z.strictObject({ itemId: z.string().min(1), quantity: quantity.positive() }))
  .refine((entries) => new Set(entries.map(({ itemId }) => itemId)).size === entries.length);

export const encounterRecord = z.strictObject({
  encounterIndex: z.int().nonnegative(),
  monsterId: z.string().min(1),
  startedAtMs: z.int().nonnegative(),
  durationMs: z.int().nonnegative(),
  outcome: z.enum(["victory", "defeat", "draw"]),
  input: json,
});

export type EncounterRecord = z.infer<typeof encounterRecord>;

const batchResult = z.strictObject({
  // O executor devolve o estado do motor; `json` rejeita o que não for JSON puro antes de persistir.
  checkpoint: json,
  resources: z.strictObject({ hp: z.int().nonnegative(), mp: z.int().nonnegative() }),
  experience: quantity,
  gold: quantity,
  loot: stacks,
  equipmentGrants: z.array(z.string().min(1)),
  consumed: stacks,
  /** Nível absoluto após o lote; ausente mantém o nível atual. */
  level: z.int().positive().max(2_147_483_647).optional(),
  /** Instante em que uma regra do jogo encerrou a atividade dentro do lote. */
  endedAtMs: z.int().nonnegative().optional(),
  endReason: z.enum(["death", "supplies"]).optional(),
  totals: z.strictObject({
    victories: z.int().nonnegative(), defeats: z.int().nonnegative(),
    draws: z.int().nonnegative(), interrupted: z.int().nonnegative(),
  }).optional(),
  /** Último encontro concluído no lote; a entrada fica no servidor para reproduzir o replay. */
  lastEncounter: encounterRecord.nullable().optional(),
});

export type ActivityBatchResult = z.infer<typeof batchResult>;

/**
 * O que o executor devolve: estado do motor e entrada de encontro ainda não validados. `advanceRunner`
 * exige JSON puro antes de persistir (`json`), então o tipo de saída é mais largo que o do schema.
 */
export type ActivityBatchOutput = Omit<z.input<typeof batchResult>, "checkpoint" | "lastEncounter"> & {
  readonly checkpoint: unknown;
  readonly lastEncounter?: (Omit<z.input<typeof encounterRecord>, "input"> & { readonly input: unknown }) | null;
};
export type ActivityCheckpoint = z.infer<typeof json>;

/** Eventos públicos de um encontro reproduzido com trace. */
export interface EncounterReplay {
  readonly combatants: readonly {
    readonly id: string;
    readonly side: "player" | "enemy";
    readonly classId: ClassId | null;
    readonly monsterId: string | null;
    readonly level: number;
    readonly maxHp: number;
    readonly maxMp: number;
    readonly hp: number;
    readonly mp: number;
  }[];
  readonly events: readonly (
    | { readonly kind: "attack"; readonly atMs: number; readonly sourceId: string; readonly targetId: string;
      readonly hit: boolean; readonly critical: boolean; readonly blocked: boolean; readonly damage: number }
    | { readonly kind: "heal"; readonly atMs: number; readonly sourceId: string; readonly targetId: string; readonly amount: number }
    | { readonly kind: "knockout"; readonly atMs: number; readonly combatantId: string }
  )[];
}

export interface ActivityRunner {
  readonly id: string;
  readonly versions: VersionRef;
  readonly continuous?: boolean;
  /** Localidade jogável atendida; o último executor registrado para ela inicia novas atividades. */
  readonly locationId?: string;
  readonly minimumLevel?: number;
  /** Itens aceitos em reserva; ausente aceita qualquer pilha. */
  readonly reservableItems?: readonly string[];
  start(input: { character: ActivityCharacter; seed: string; reserved: readonly ActivityStack[] }): unknown;
  advance(input: {
    checkpoint: unknown;
    seed: string;
    fromMs: number;
    toMs: number;
    closing: boolean;
    reserved: readonly ActivityStack[];
  }): ActivityBatchOutput;
  observe?(checkpoint: unknown, toMs: number, reserved: readonly ActivityStack[]): LiveActivityScene;
  /** Reproduz um encontro registrado; deve chegar ao mesmo resultado gravado. */
  replay?(record: EncounterRecord): EncounterReplay;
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

export function replayRunner(runner: ActivityRunner, record: EncounterRecord) {
  if (runner.replay === undefined) throw simulationFailure();
  try {
    return runner.replay(record);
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
