import type {
  ActivityPace, LiveActivityScene, LocationEncounter, ProfessionActivityInfo, ReplayAffliction, ReplayBarrier, ReplayCast, ReplayCombatant, ReplayEvent,
  ReplayPresence,
} from "@medieval-rpg/contracts";
import {
  equipmentRarities, type PveActivityCharacter, type PveParty, type ProfessionContent, professionIds, type VersionRef,
} from "@medieval-rpg/game-types";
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
  stageIndex: z.int().nonnegative().optional(),
  input: json,
});

export type EncounterRecord = z.infer<typeof encounterRecord>;

// Janela de apresentação, não de simulação: uma aba que voltar muito depois vê o presente.
export const watchedFinisherWindowMs = 3_000;
export function isWatchedFinisher(record: Pick<EncounterRecord, "encounterIndex" | "startedAtMs" | "durationMs">, elapsed: number, watching?: number) {
  const age = elapsed - record.startedAtMs - record.durationMs;
  return record.encounterIndex === watching && age >= 0 && age <= watchedFinisherWindowMs;
}

export const dungeonRunWitness = z.strictObject({
  runStart: z.int().nonnegative(), reachedStage: z.int().nonnegative(),
  completedStages: z.array(z.int().nonnegative()),
  outcome: z.enum(["victory", "defeat", "draw"]).optional(),
  firstFall: encounterRecord.optional(),
});
export const dungeonBatchWitness = {
  dungeonRuns: z.array(dungeonRunWitness).max(2).optional(),
  dungeonHighestStage: z.int().nonnegative().optional(),
};

const resources = z.strictObject({ hp: z.int().nonnegative(), mp: z.int().nonnegative() });
const level = z.int().positive().max(2_147_483_647);

const batchBase = z.strictObject({
  // O executor devolve o estado do motor; `json` rejeita o que não for JSON puro antes de persistir.
  checkpoint: json,
  gold: quantity,
  loot: stacks,
  equipmentGrants: z.array(z.string().min(1)),
  /** Itens de `equipmentGrants` com a raridade; executores sem raridade podem omitir (todos Comuns). */
  equipmentDrops: z.array(z.strictObject({ definitionId: z.string().min(1), rarity: z.enum(equipmentRarities) })).optional(),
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
  ...dungeonBatchWitness,
  members: z.array(z.strictObject({ characterId: z.uuidv7(), resources, experience: quantity, level })).length(3),
  endReason: z.literal("defeat-limit").optional(),
  /** Runs de dungeon concluídas no lote. */
  clears: z.int().nonnegative().optional(),
});
/**
 * Lote de coleta ou fabricação: o ouro ganho é sempre zero; `loot` e `equipmentDrops` são os produtos, `consumed` os
 * insumos das unidades concluídas e `profession` o que não cabe no modelo de combate. `reserved` é a reserva que o
 * motor ainda considera comprometida; a liquidação a confere com a reserva persistida antes de aplicar o lote.
 */
const professionBatch = batchBase.extend({
  profession: z.strictObject({
    kind: z.enum(["gathering", "crafting"]),
    cycles: z.int().nonnegative().optional(),
    units: z.int().nonnegative().optional(),
    completed: z.array(z.strictObject({ recipeId: z.string().min(1), units: z.int().positive() })),
    /** XP ganha no lote por profissão; ausente quando nada foi ganho. */
    progress: z.array(z.strictObject({ professionId: z.enum(professionIds), experience: quantity.positive(), levelBefore: level, level })),
    goldConsumed: quantity,
    reserved: z.strictObject({ stacks, gold: quantity }),
  }),
  endReason: z.enum(["completed", "time-limit"]).optional(),
});
const batchResult = z.union([soloBatch, partyBatch, professionBatch]);
export type ProfessionBatchResult = z.infer<typeof professionBatch>;
export type CombatBatchResult = Exclude<ActivityBatchResult, ProfessionBatchResult>;

export function isProfessionBatch(batch: ActivityBatchResult): batch is ProfessionBatchResult {
  return "profession" in batch;
}

export type ActivityBatchResult = z.infer<typeof batchResult>;

/**
 * O que o executor devolve: estado do motor e entrada de encontro ainda não validados. `advanceRunner`
 * exige JSON puro antes de persistir (`json`), então o tipo de saída é mais largo que o do schema.
 */
type ReadonlyArrays<T> = {
  [Key in keyof T]: NonNullable<T[Key]> extends (infer Entry)[] ? readonly Entry[] | Extract<T[Key], undefined> : T[Key];
};
type BatchOutput<T extends z.input<typeof batchResult>> = ReadonlyArrays<Omit<T, "checkpoint" | "lastEncounter">> & {
  readonly checkpoint: unknown;
  readonly lastEncounter?: (Omit<z.input<typeof encounterRecord>, "input"> & { readonly input: unknown }) | null;
};
type SoloBatchOutput = BatchOutput<z.input<typeof soloBatch>>;
type PartyBatchOutput = BatchOutput<z.input<typeof partyBatch>>;
type ProfessionBatchOutput = BatchOutput<z.input<typeof professionBatch>>;
export type ActivityBatchOutput = SoloBatchOutput | PartyBatchOutput | ProfessionBatchOutput;
export type ActivityCheckpoint = z.infer<typeof json>;

/** Eventos públicos de um encontro reproduzido com trace. */
export interface EncounterReplay {
  readonly dungeonCleared?: true;
  readonly combatants: readonly ReplayCombatant[];
  readonly events: readonly ReplayEvent[];
  readonly casts?: readonly ReplayCast[];
  readonly barriers?: readonly ReplayBarrier[];
  readonly afflictions?: readonly ReplayAffliction[];
  /** Somente em trechos de ondas: presença de quem já surgiu. */
  readonly waves?: { readonly total: number; readonly presence: readonly ReplayPresence[] };
}

interface ActivityRunnerBase<Output extends ActivityBatchOutput> {
  readonly id: string;
  readonly versions: VersionRef;
  readonly continuous?: boolean;
  readonly characterSkills?: true;
  /** Localidade jogável atendida; o último executor registrado para ela inicia novas atividades. */
  readonly locationId?: string;
  readonly minimumLevel?: number;
  /** Ritmo de uma expedição em ondas (D-350); `minimumLevel` já é o do ritmo. */
  readonly pace?: ActivityPace;
  /** Etapas da run, com o chefe, quando a localidade é uma dungeon. */
  readonly dungeonStages?: number;
  /** Executor mantido para liquidar e reproduzir atividades existentes, sem novos inícios (D-290). */
  readonly retired?: true;
  /** Itens aceitos em reserva; ausente aceita qualquer pilha. */
  readonly reservableItems?: readonly string[];
  readonly potionThresholdPercent?: number;
  /** Encontros, ouro e chances de drop publicados no mapa (D-222, seção 13.5). */
  readonly encounters?: readonly LocationEncounter[];
  advance(input: {
    checkpoint: unknown;
    seed: string;
    fromMs: number;
    toMs: number;
    closing: boolean;
    reserved: readonly ActivityStack[];
  }): Output;
  observe?(checkpoint: unknown, toMs: number, reserved: readonly ActivityStack[], watchingEncounter?: number): LiveActivityScene;
  /** Reproduz um encontro registrado; deve chegar ao mesmo resultado gravado. */
  replay?(record: EncounterRecord): EncounterReplay;
}

interface StartInput { seed: string; reserved: readonly ActivityStack[]; potionThresholdBps?: number }

export interface SoloActivityRunner extends ActivityRunnerBase<SoloBatchOutput> {
  readonly mode?: "solo";
  start(input: StartInput & { character: PveActivityCharacter }): unknown;
}

export interface PartyActivityRunner extends ActivityRunnerBase<PartyBatchOutput> {
  readonly mode: "trio";
  start(input: StartInput & { party: PveParty }): unknown;
}

/**
 * O que o checkpoint informa da atividade de profissão. A reserva remanescente da fabricação vive nas tabelas de
 * reserva, não no checkpoint, e o `ActivitiesService` a acrescenta ao projetar a atividade.
 */
export type ProfessionActivityDescription = ProfessionActivityInfo extends infer Info
  ? Info extends { kind: "crafting" } ? Omit<Info, "reserved"> : Info : never;

/**
 * Coleta ou fabricação (M4.01): solo, com prazo fixo e sem combate. Não tem localidade de combate; as rotas de
 * profissões iniciam a atividade com o conteúdo do executor e o `ActivitiesService` só a liquida.
 */
export interface ProfessionActivityRunner extends ActivityRunnerBase<ProfessionBatchOutput> {
  readonly mode: "profession";
  readonly profession: "gathering" | "crafting";
  readonly content: ProfessionContent;
  /** Projeção pública do checkpoint; lança se o checkpoint for inválido. */
  describe(checkpoint: unknown): ProfessionActivityDescription;
  /**
   * Instante (ms desde o início) em que um pedido de parada feito em `requestedMs` encerra a atividade. Presente quando
   * a atividade não admite corte imediato (coleta: o ciclo iniciado nunca é interrompido); ausente quando a parada é
   * imediata (fabricação, D-306). Lança se o checkpoint for inválido.
   */
  stopAtMs?(checkpoint: unknown, requestedMs: number): number;
}

export type CombatActivityRunner = SoloActivityRunner | PartyActivityRunner;
export type ActivityRunner = CombatActivityRunner | ProfessionActivityRunner;

/**
 * Índices dos executores registrados. O último executor não aposentado de cada localidade e o último de cada profissão
 * iniciam as novas atividades; um executor `retired` só liquida e reproduz, e nunca ocupa a localidade, qualquer que
 * seja a ordem do registro. Onde há ritmos, `paces` guarda o último executor de cada um e `locations` o do `normal`;
 * um executor sem ritmo registrado depois volta a atender a localidade sozinho.
 */
export function indexRunners(registered: readonly ActivityRunner[]) {
  const runners = new Map<string, ActivityRunner>();
  const locations = new Map<string, CombatActivityRunner>();
  const professions = new Map<ProfessionActivityRunner["profession"], ProfessionActivityRunner>();
  const paces = new Map<string, Map<ActivityPace, CombatActivityRunner>>();
  for (const runner of registered) {
    if (runners.has(runner.id)) throw new Error("Executor de atividade já registrado.");
    runners.set(runner.id, runner);
    if (runner.mode === "profession") professions.set(runner.profession, runner);
    else if (runner.locationId !== undefined && !runner.retired) {
      if (runner.pace === undefined) {
        paces.delete(runner.locationId);
        locations.set(runner.locationId, runner);
      } else {
        const offered = paces.get(runner.locationId) ?? new Map<ActivityPace, CombatActivityRunner>();
        paces.set(runner.locationId, offered.set(runner.pace, runner));
        if (runner.pace === "normal") locations.set(runner.locationId, runner);
      }
    }
  }
  return { runners, locations, professions, paces };
}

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
