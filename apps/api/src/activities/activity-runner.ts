import type { LiveActivityScene, ReplayCast, ReplayCombatant, ReplayEvent } from "@medieval-rpg/contracts";
import type { PveActivityCharacter, PveParty, VersionRef } from "@medieval-rpg/game-types";
import { ServiceUnavailableException } from "@nestjs/common";
import { z } from "zod";

export interface ActivityStack {
  readonly itemId: string;
  readonly quantity: bigint;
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

const resources = z.strictObject({ hp: z.int().nonnegative(), mp: z.int().nonnegative() });
const level = z.int().positive().max(2_147_483_647);

const batchBase = z.strictObject({
  // O executor devolve o estado do motor; `json` rejeita o que não for JSON puro antes de persistir.
  checkpoint: json,
  gold: quantity,
  loot: stacks,
  equipmentGrants: z.array(z.string().min(1)),
  consumed: stacks,
  /** Instante em que uma regra do jogo encerrou a atividade dentro do lote. */
  endedAtMs: z.int().nonnegative().optional(),
  totals: z.strictObject({
    victories: z.int().nonnegative(), defeats: z.int().nonnegative(),
    draws: z.int().nonnegative(), interrupted: z.int().nonnegative(),
  }).optional(),
  /** Último encontro concluído no lote; a entrada fica no servidor para reproduzir o replay. */
  lastEncounter: encounterRecord.nullable().optional(),
});

const soloBatch = batchBase.extend({ resources, experience: quantity, level: level.optional(), endReason: z.enum(["death", "supplies"]).optional() });
const partyBatch = batchBase.extend({
  members: z.array(z.strictObject({ characterId: z.uuidv7(), resources, experience: quantity, level })).length(3),
  endReason: z.literal("defeat-limit").optional(),
});
const batchResult = z.union([soloBatch, partyBatch]);

export type ActivityBatchResult = z.infer<typeof batchResult>;

/**
 * O que o executor devolve: estado do motor e entrada de encontro ainda não validados. `advanceRunner`
 * exige JSON puro antes de persistir (`json`), então o tipo de saída é mais largo que o do schema.
 */
type ReadonlyArrays<T> = { [Key in keyof T]: T[Key] extends (infer Entry)[] ? readonly Entry[] : T[Key] };
type BatchOutput<T extends z.input<typeof batchResult>> = ReadonlyArrays<Omit<T, "checkpoint" | "lastEncounter">> & {
  readonly checkpoint: unknown;
  readonly lastEncounter?: (Omit<z.input<typeof encounterRecord>, "input"> & { readonly input: unknown }) | null;
};
type SoloBatchOutput = BatchOutput<z.input<typeof soloBatch>>;
type PartyBatchOutput = BatchOutput<z.input<typeof partyBatch>>;
export type ActivityBatchOutput = SoloBatchOutput | PartyBatchOutput;
export type ActivityCheckpoint = z.infer<typeof json>;

/** Eventos públicos de um encontro reproduzido com trace. */
export interface EncounterReplay {
  readonly combatants: readonly ReplayCombatant[];
  readonly events: readonly ReplayEvent[];
  readonly casts?: readonly ReplayCast[];
}

interface ActivityRunnerBase<Output extends ActivityBatchOutput> {
  readonly id: string;
  readonly versions: VersionRef;
  readonly continuous?: boolean;
  readonly characterSkills?: true;
  /** Localidade jogável atendida; o último executor registrado para ela inicia novas atividades. */
  readonly locationId?: string;
  readonly minimumLevel?: number;
  /** Itens aceitos em reserva; ausente aceita qualquer pilha. */
  readonly reservableItems?: readonly string[];
  advance(input: {
    checkpoint: unknown;
    seed: string;
    fromMs: number;
    toMs: number;
    closing: boolean;
    reserved: readonly ActivityStack[];
  }): Output;
  observe?(checkpoint: unknown, toMs: number, reserved: readonly ActivityStack[]): LiveActivityScene;
  /** Reproduz um encontro registrado; deve chegar ao mesmo resultado gravado. */
  replay?(record: EncounterRecord): EncounterReplay;
}

interface StartInput { seed: string; reserved: readonly ActivityStack[] }

export interface SoloActivityRunner extends ActivityRunnerBase<SoloBatchOutput> {
  readonly mode?: "solo";
  start(input: StartInput & { character: PveActivityCharacter }): unknown;
}

export interface PartyActivityRunner extends ActivityRunnerBase<PartyBatchOutput> {
  readonly mode: "trio";
  start(input: StartInput & { party: PveParty }): unknown;
}

export type ActivityRunner = SoloActivityRunner | PartyActivityRunner;

export function simulationFailure() {
  return new ServiceUnavailableException("Não foi possível processar a atividade. Tente novamente.");
}

export function startRunner(start: () => unknown) {
  try {
    return json.parse(start());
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
