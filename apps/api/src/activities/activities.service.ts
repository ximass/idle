import { randomBytes } from "node:crypto";
import {
  type ActivityKind, type ActivityPace, activityPace, combatPosition, type DungeonDebrief, encounterScene, equipmentAppearance, offlineActivityLimitMs, potionThresholdPercent, type ReplayCombatant, type TrioFormation,
} from "@medieval-rpg/contracts";
import { rankSkillLoadout } from "@medieval-rpg/game-engine";
import { BPS_SCALE, type PveActivityCharacter, type PvePartyCharacter } from "@medieval-rpg/game-types";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { and, desc, eq, gt, gte, inArray, isNull, lt, lte, sql } from "drizzle-orm";
import { z } from "zod";
import { readPresenceEnd } from "../auth/presence.service.js";
import { activeCharacter } from "../characters/active-character.js";
import { readBuild, readLearnedSkills, readLoadout } from "../characters/character-skill-loadout.js";
import { allocatedPoints, readCombatProfile } from "../characters/combat-profile.js";
import type { DatabaseService, DatabaseTransaction } from "../db/database.service.js";
import {
  accounts, activities, activityGoldReservations, activityParticipants, activitySettlements, characterResources, characters, economyOperations,
  equipmentInstances, inventoryMovements, inventoryReservations,
} from "../db/schema.js";
import { applyAssetChanges } from "../economy/asset-changes.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";
import { forCharacter, ResultAccumulator, type SettlementSummary, settledEquipmentSchema, settlementSummary } from "./activity-results.js";
import {
  type ActivityRunner, advanceRunner, type CombatActivityRunner, dungeonBatchWitness, dungeonRunWitness, type EncounterRecord, encounterRecord, indexRunners, isProfessionBatch, type ProfessionActivityDescription, type ProfessionActivityRunner,
  isWatchedFinisher, replayRunner, simulationFailure, startRunner, watchedFinisherWindowMs,
} from "./activity-runner.js";
import {
  type ActivityRow, type ActivityState, readGoldReservation, readParticipants, readReservations, settleBatch,
} from "./activity-settlement.js";
import { settleProfessionBatch } from "./profession-settlement.js";

const batchDurationMs = 15 * 60_000;
const conflictLimit = 8;
/** O relatório cobre no máximo os últimos 30 dias; um `since` anterior é limitado a esse início. */
const reportWindowMs = 30 * 24 * 60 * 60_000;

/** Resumo sem o registro de replay, que carrega a entrada completa do encontro e só o replay consulta. */
const summaryWithoutReplay = sql<unknown>`${activitySettlements.summary} - 'replay' - 'dungeonRuns' - 'dungeonHighestStage'`;

const debriefSettlement = settlementSummary.pick({ consumed: true, clears: true }).extend({
  ...dungeonBatchWitness,
  dungeonRuns: z.array(dungeonRunWitness.omit({ firstFall: true }).extend({ hasFall: z.boolean() })).max(2).nullable(),
  legacyStage: z.int().nonnegative().nullable(),
});

/** O UUID da liquidação é a chave da operação que concedeu as instâncias na mesma transação. */
const settledEquipment = sql<unknown>`(
  select coalesce(jsonb_agg(jsonb_build_object(
    'definitionId', ${equipmentInstances.definitionId}, 'definitionVersion', ${equipmentInstances.definitionVersion},
    'rarity', ${equipmentInstances.rarity}
  )), '[]'::jsonb)
  from ${economyOperations}
  join ${inventoryMovements} on ${inventoryMovements.operationId} = ${economyOperations.id}
    and ${inventoryMovements.kind} = 'grant'
  join ${equipmentInstances} on ${equipmentInstances.id} = ${inventoryMovements.equipmentId}
  where ${economyOperations.accountId} = ${activities.accountId}
    and ${economyOperations.kind} = 'assets'
    and ${economyOperations.reason} = 'activity-settlement'
    and ${economyOperations.operationKey} = ${activitySettlements.id}
)`;

const reservedStacks = z.array(z.strictObject({
  itemId: z.string().min(1), quantity: z.bigint().positive().max(9_223_372_036_854_775_807n),
})).default([]).refine((entries) => new Set(entries.map(({ itemId }) => itemId)).size === entries.length);

const characterIdInput = z.uuidv7().transform((value) => value.toLowerCase());
const locationIdInput = z.string().min(1);
const startFields = {
  operationKey: z.uuid().transform((value) => value.toLowerCase()),
  reserved: reservedStacks,
};
const locationFields = { ...startFields, locationId: locationIdInput, potionThresholdPercent: potionThresholdPercent.optional() };
const locationStartInput = z.strictObject({ ...locationFields, characterId: characterIdInput, pace: activityPace.optional() });
const trioStartInput = z.strictObject({
  ...locationFields,
  formation: z.strictObject({ front: characterIdInput, middle: characterIdInput, rear: characterIdInput })
    .refine((formation) => new Set(Object.values(formation)).size === 3),
});
const startInput = z.strictObject({ ...startFields, characterId: characterIdInput, runnerId: z.string().min(1) });

export interface ActivityRuntime {
  readonly runners: readonly ActivityRunner[];
  readonly now?: () => number;
}

/** `stop` pede a parada antes de reconciliar; sem ele, a atividade já tem o encerramento devido e só precisa ser liquidada. */
class ActiveParticipation extends Error {
  constructor(readonly activityId: string, readonly stop = true) { super("Atividade produtiva em andamento."); }
}


/** Participação aberta do personagem em uma atividade produtiva, com o executor que a liquida. */
export function findParticipation(tx: DatabaseTransaction, accountId: string, characterId: string) {
  return tx.select({
    activityId: activityParticipants.activityId, runnerId: activities.runnerId, startedAt: activities.startedAt,
    expiresAt: activities.expiresAt, stopMs: activities.stopMs,
  }).from(activityParticipants)
    .innerJoin(activities, eq(activities.id, activityParticipants.activityId)).where(and(
      eq(activityParticipants.accountId, accountId), eq(activityParticipants.characterId, characterId),
      isNull(activityParticipants.releasedAt),
    ));
}

/** Quem pede a parada de uma participação aberta: mudanças de combate ignoram as atividades de profissão. */
export type InactiveScope = "combat" | "any";

/** Informação pública da atividade de profissão; um checkpoint ilegível não derruba a listagem. */
function describeProfession(runner: ProfessionActivityRunner, checkpoint: unknown): ProfessionActivityDescription | undefined {
  try {
    return runner.describe(checkpoint);
  } catch {
    return undefined;
  }
}

function readActivity(tx: DatabaseTransaction, accountId: string, id: string) {
  return tx.select().from(activities).where(and(eq(activities.accountId, accountId), eq(activities.id, id)));
}

function combatantsWithEquipment(combatants: readonly ReplayCombatant[], participants: ActivityState["participants"]) {
  const appearances = new Map(participants.map(({ characterId, equipmentAppearance: snapshot }) =>
    [characterId, equipmentAppearance.safeParse(snapshot).data]));
  return combatants.map((fighter) => {
    const appearance = appearances.get(fighter.id);
    return appearance === undefined ? fighter : { ...fighter, equipmentAppearance: appearance };
  });
}

async function readStartProfile(tx: DatabaseTransaction, character: typeof characters.$inferSelect, runner: ActivityRunner) {
  const characterId = character.id;
  const [resources] = await tx.select({ hp: characterResources.hp, mp: characterResources.mp })
    .from(characterResources).where(eq(characterResources.characterId, characterId));
  const { weaponId, modifiers, equipmentAppearance } = await readCombatProfile(tx, characterId, character.classId);
  const skillLoadout = runner.characterSkills
    ? rankSkillLoadout(readLoadout(await readBuild(tx, characterId, "pve")), await readLearnedSkills(tx, characterId))
    : undefined;
  const profile: PveActivityCharacter = {
    id: characterId, classId: character.classId, level: character.level, experience: character.experience,
    allocated: allocatedPoints(character), resources: resources ?? null, weaponId, modifiers,
    ...(skillLoadout === undefined ? {} : { skillLoadout }),
  };
  return { profile, equipmentAppearance };
}

type ActivityTiming = Pick<ActivityRow, "startedAt" | "expiresAt" | "stopMs">;

function activityExpiry(row: ActivityTiming, presenceEnd: Date | null, now: number): Date | null {
  if (row.expiresAt !== null) return row.expiresAt;
  const lastEnd = presenceEnd?.getTime() ?? row.startedAt.getTime();
  if (lastEnd > now) return null;
  return new Date(Math.max(row.startedAt.getTime(), lastEnd) + offlineActivityLimitMs);
}

/** Instante relativo em que a atividade fecha: a parada pedida ou o prazo; `null` enquanto nenhum dos dois existe. */
function activityCutoff(row: ActivityTiming, expiry: Date | null): number | null {
  return row.stopMs ?? (expiry === null ? null : expiry.getTime() - row.startedAt.getTime());
}

/** Executor cuja parada é agendada para depois do pedido (coleta: fim do ciclo em andamento, D-310). */
function defersStop(runner: ActivityRunner | undefined): boolean {
  return runner?.mode === "profession" && runner.stopAtMs !== undefined;
}

export class ActivitiesService {
  readonly now: () => number;
  private readonly runners: ReadonlyMap<string, ActivityRunner>;
  private readonly locations: ReadonlyMap<string, CombatActivityRunner>;
  private readonly professions: ReadonlyMap<ProfessionActivityRunner["profession"], ProfessionActivityRunner>;
  private readonly paces: ReadonlyMap<string, ReadonlyMap<ActivityPace, CombatActivityRunner>>;

  constructor(private readonly database: DatabaseService, runtime: ActivityRuntime) {
    this.now = runtime.now ?? Date.now;
    ({ runners: this.runners, locations: this.locations, professions: this.professions, paces: this.paces } = indexRunners(runtime.runners));
  }

  /** Localidade atendida por um executor registrado, inclusive os históricos; ausente para executor desconhecido ou de profissão. */
  runnerLocation(runnerId: string): string | undefined {
    return this.runners.get(runnerId)?.locationId;
  }

  /** Executor que inicia as novas coletas ou filas de fabricação; ausente quando nenhum foi registrado. */
  professionRunner(profession: ProfessionActivityRunner["profession"]): ProfessionActivityRunner | undefined {
    return this.professions.get(profession);
  }

  private kindOf(runner: ActivityRunner | undefined): ActivityKind | undefined {
    if (runner === undefined) return undefined;
    return runner.mode === "profession" ? runner.profession : runner.mode === "trio" ? "dungeon" : "expedition";
  }

  private project(
    { id, runnerId, startedAt, expiresAt, processedMs, stopMs, finishedAt, endReason, checkpoint }: ActivityRow, characterId: string,
  ) {
    const runner = this.runners.get(runnerId);
    const locationId = runner?.locationId ?? null;
    const kind = this.kindOf(runner);
    const profession = runner?.mode === "profession" ? describeProfession(runner, checkpoint) : undefined;
    return {
      id, characterId, runnerId, ...(kind === undefined ? {} : { kind }), locationId, ...(runner?.pace === undefined ? {} : { pace: runner.pace }), startedAt, expiresAt, processedMs, stopMs, finishedAt, endReason,
      ...(profession === undefined ? {} : { profession }),
    };
  }

  /** Projeção pública de uma atividade recém-iniciada ou repetida, com o resultado das liquidações. */
  present(row: ActivityRow, characterId: string) {
    return this.withResult(this.project(row, characterId));
  }

  /** Localidades com executor registrado e seus requisitos públicos. */
  listLocations() {
    return [...this.locations].map(([id, runner]) => ({
      id, mode: runner.mode ?? "solo", minimumLevel: runner.minimumLevel ?? 1, reservableItems: [...(runner.reservableItems ?? [])],
      ...(runner.potionThresholdPercent === undefined ? {} : { potionThresholdPercent: runner.potionThresholdPercent }),
      ...(runner.dungeonStages === undefined ? {} : { dungeon: { stages: runner.dungeonStages } }),
      ...this.publicPaces(id),
      encounters: structuredClone(runner.encounters ?? []),
    }));
  }

  private publicPaces(locationId: string) {
    const offered = this.paces.get(locationId);
    if (offered === undefined) return {};
    return { paces: activityPace.options.flatMap((id) => {
      const runner = offered.get(id);
      return runner === undefined ? [] : [{ id, minimumLevel: runner.minimumLevel ?? 1 }];
    }) };
  }

  /**
   * Reserva remanescente de cada fabricação, lida das tabelas de reserva: o que ainda está comprometido e voltará à
   * conta no encerramento. Atividades encerradas, e ouro sem reserva, aparecem zerados.
   */
  private async readCraftingReservations(projections: readonly { id: string; profession?: ProfessionActivityDescription }[]) {
    const ids = projections.filter(({ profession }) => profession?.kind === "crafting").map(({ id }) => id);
    const reservations = new Map<string, { stacks: { itemId: string; quantity: string }[]; gold: string }>(
      ids.map((id) => [id, { stacks: [], gold: "0" }]),
    );
    if (ids.length === 0) return reservations;
    const [stacks, gold] = await Promise.all([
      this.database.db.select({ activityId: inventoryReservations.activityId, itemId: inventoryReservations.itemId, remaining: inventoryReservations.remaining })
        .from(inventoryReservations)
        .where(and(inArray(inventoryReservations.activityId, ids), gt(inventoryReservations.remaining, 0n)))
        .orderBy(inventoryReservations.itemId),
      this.database.db.select({ activityId: activityGoldReservations.activityId, remaining: activityGoldReservations.remaining })
        .from(activityGoldReservations).where(inArray(activityGoldReservations.activityId, ids)),
    ]);
    for (const { activityId, itemId, remaining } of stacks) reservations.get(activityId)?.stacks.push({ itemId, quantity: remaining.toString() });
    for (const { activityId, remaining } of gold) {
      const reservation = reservations.get(activityId);
      if (reservation !== undefined) reservation.gold = remaining.toString();
    }
    return reservations;
  }

  private async withResults<T extends { id: string; characterId: string; profession?: ProfessionActivityDescription }>(projections: readonly T[]) {
    const ids = [...new Set(projections.map(({ id }) => id))];
    if (ids.length === 0) return [];
    const [rows, participants, reservations] = await Promise.all([
      this.database.db.select({ activityId: activitySettlements.activityId, summary: summaryWithoutReplay, drops: settledEquipment })
        .from(activitySettlements).innerJoin(activities, eq(activities.id, activitySettlements.activityId))
        .where(inArray(activitySettlements.activityId, ids)),
      this.database.db.select({
        activityId: activityParticipants.activityId, characterId: activityParticipants.characterId, position: activityParticipants.position,
      }).from(activityParticipants).where(inArray(activityParticipants.activityId, ids)),
      this.readCraftingReservations(projections),
    ]);
    const byActivity = new Map<string, SettlementSummary[]>();
    for (const { activityId, summary, drops } of rows) {
      const summaries = byActivity.get(activityId) ?? [];
      summaries.push({ ...settlementSummary.parse(summary), equipmentDrops: settledEquipmentSchema.parse(drops) });
      byActivity.set(activityId, summaries);
    }
    const results = (id: string, characterId: string) => {
      const result = new ResultAccumulator();
      for (const summary of byActivity.get(id) ?? []) result.add(forCharacter(summary, characterId, true));
      return result.toJSON();
    };
    return projections.map((full) => {
      // A fabricação ganha a reserva remanescente persistida; coleta e combate seguem como o executor descreve.
      const { profession, ...rest } = full;
      const reserved = reservations.get(full.id);
      const projection = profession === undefined ? rest
        : { ...rest, profession: profession.kind === "crafting" && reserved !== undefined ? { ...profession, reserved } : profession };
      const members = participants.filter(({ activityId }) => activityId === projection.id);
      const result = results(projection.id, projection.characterId);
      if (members.length === 1) return { ...projection, result };
      if (members.length !== 3) throw simulationFailure();
      const party = members.toSorted((a, b) => combatPosition.options.indexOf(a.position) - combatPosition.options.indexOf(b.position))
        .map(({ characterId, position }) => ({
          characterId, position, result: characterId === projection.characterId ? result : results(projection.id, characterId),
        }));
      return { ...projection, result, party };
    });
  }

  private async withResult<T extends { id: string; characterId: string; profession?: ProfessionActivityDescription }>(projection: T) {
    const [withResult] = await this.withResults([projection]);
    if (withResult === undefined) throw simulationFailure();
    return withResult;
  }

  /** Inicia a atividade pelo executor atual da localidade. */
  async startAtLocation(accountId: string, input: z.input<typeof locationStartInput>) {
    const parsed = locationStartInput.safeParse(input);
    if (!parsed.success) throw new BadRequestException("Parâmetros de atividade inválidos.");
    const { locationId, pace, ...rest } = parsed.data;
    const current = this.locations.get(locationId);
    if (current === undefined || current.mode === "trio") throw new NotFoundException("Localidade indisponível.");
    const runner = pace === undefined ? current : this.paces.get(locationId)?.get(pace);
    if (runner === undefined) throw new BadRequestException("A localidade não oferece esse ritmo.");
    return this.withResult(await this.startActivity(accountId, rest.characterId, runner.id, rest.operationKey, rest.reserved, locationId, rest.potionThresholdPercent));
  }

  async startTrioAtLocation(accountId: string, input: z.input<typeof trioStartInput>) {
    const parsed = trioStartInput.safeParse(input);
    if (!parsed.success) throw new BadRequestException("Escolha três personagens diferentes, um em cada posição.");
    const { locationId, formation, operationKey, reserved, potionThresholdPercent: threshold } = parsed.data;
    const runner = this.locations.get(locationId);
    if (runner?.mode !== "trio") throw new NotFoundException("Localidade em trio indisponível.");
    return this.withResult(await this.startActivity(accountId, formation, runner.id, operationKey, reserved, locationId, threshold));
  }

  async listActive(accountId: string) {
    const rows = await this.database.db.select({ row: activities, characterId: activityParticipants.characterId })
      .from(activities).innerJoin(activityParticipants, eq(activities.id, activityParticipants.activityId))
      .where(and(eq(activities.accountId, accountId), isNull(activityParticipants.releasedAt)))
      .orderBy(activities.id);
    return this.withResults(rows.map(({ row, characterId }) => this.project(row, characterId)));
  }

  /** Última atividade de cada personagem ativo, aberta ou encerrada, sem reconciliar. */
  async listLatest(accountId: string) {
    const rows = await this.database.db.selectDistinctOn([activityParticipants.characterId], {
      row: activities, characterId: activityParticipants.characterId,
    }).from(activities)
      .innerJoin(activityParticipants, eq(activities.id, activityParticipants.activityId))
      .innerJoin(characters, eq(characters.id, activityParticipants.characterId))
      .where(and(eq(activities.accountId, accountId), isNull(characters.deletedAt)))
      .orderBy(activityParticipants.characterId, desc(activities.id));
    return this.withResults(rows.map(({ row, characterId }) => this.project(row, characterId)));
  }

  /**
   * Soma, por personagem, as liquidações gravadas no intervalo semiaberto `[since, generatedAt)`. O
   * relatório só descreve resultados já liquidados; não concede nada.
   *
   * `generatedAt` é o cursor do próximo relatório e nenhuma liquidação pode ser gravada depois dele
   * com `createdAt` anterior. A liquidação lê o relógio e faz commit sob o lock exclusivo da conta; o
   * relatório toma o lock compartilhado, espera os commits em andamento e só então lê o relógio e a
   * consulta (READ COMMITTED: o snapshot nasce após a espera). Toda liquidação posterior tem
   * `createdAt >= generatedAt`, inclusive em empate de milissegundo, coberto pelo limite inferior
   * inclusivo do próximo relatório.
   */
  async report(accountId: string, requestedSince: Date) {
    return this.database.db.transaction(async (tx) => {
      const [account] = await tx.select({ id: accounts.id }).from(accounts)
        .where(eq(accounts.id, accountId)).for("share");
      if (account === undefined) throw new NotFoundException("Conta indisponível.");
      const generatedAt = new Date(this.now());
      const since = new Date(Math.max(requestedSince.getTime(), generatedAt.getTime() - reportWindowMs));
      const settlements = await tx.select({
        summary: summaryWithoutReplay, closing: activitySettlements.closing, characterId: activityParticipants.characterId,
        position: activityParticipants.position, activityId: activities.id, runnerId: activities.runnerId, drops: settledEquipment,
      }).from(activitySettlements)
        .innerJoin(activities, eq(activities.id, activitySettlements.activityId))
        .innerJoin(activityParticipants, eq(activityParticipants.activityId, activities.id))
        .where(and(eq(activities.accountId, accountId), gte(activitySettlements.createdAt, since),
          lt(activitySettlements.createdAt, generatedAt)))
        .orderBy(activitySettlements.createdAt);
      const characters = new Map<string, { result: ResultAccumulator; finishedActivities: number }>();
      const parties = new Map<string, { result: ResultAccumulator; locationId: string | null; finished: boolean }>();
      for (const { summary, closing, characterId, position, activityId, runnerId, drops } of settlements) {
        const parsed = { ...settlementSummary.parse(summary), equipmentDrops: settledEquipmentSchema.parse(drops) };
        const entry = characters.get(characterId) ?? { result: new ResultAccumulator(), finishedActivities: 0 };
        entry.result.add(forCharacter(parsed, characterId, false));
        if (closing) entry.finishedActivities += 1;
        characters.set(characterId, entry);
        if (parsed.members !== undefined && position === "front") {
          const party = parties.get(activityId) ?? {
            result: new ResultAccumulator(), locationId: this.runners.get(runnerId)?.locationId ?? null, finished: false,
          };
          party.result.add(parsed);
          party.finished ||= closing;
          parties.set(activityId, party);
        }
      }
      return {
        since: since.toISOString(),
        generatedAt: generatedAt.toISOString(),
        characters: [...characters].map(([characterId, { result, finishedActivities }]) => ({
          characterId, ...result.toJSON(), finishedActivities,
        })),
        ...(parties.size === 0 ? {} : { parties: [...parties].map(([activityId, { result, locationId, finished }]) => ({
          activityId, locationId, finished, ...result.toJSON(),
        })) }),
      };
    });
  }

  /** Leitura do balanço de dungeon: não reconcilia a atividade nem volta a entregar recompensas. */
  async dungeonDebrief(accountId: string, id: string): Promise<DungeonDebrief> {
    const [row] = await this.database.db.select().from(activities)
      .where(and(eq(activities.accountId, accountId), eq(activities.id, id)));
    const runner = row && this.runners.get(row.runnerId);
    if (row === undefined || runner?.mode !== "trio" || runner.dungeonStages === undefined) {
      throw new NotFoundException("Dungeon indisponível.");
    }
    const totalStages = runner.dungeonStages;
    const potionId = runner.reservableItems?.[0];
    const [rows, reservations] = await Promise.all([
      this.database.db.select({
        report: sql<unknown>`(${activitySettlements.summary} - 'replay' - 'dungeonRuns') || jsonb_build_object(
          'legacyStage', ${activitySettlements.summary} -> 'replay' -> 'stageIndex',
          'dungeonRuns', case when ${activitySettlements.summary} ? 'dungeonRuns' then coalesce((
            select jsonb_agg((entry - 'firstFall') || jsonb_build_object('hasFall', entry ? 'firstFall'))
            from jsonb_array_elements(${activitySettlements.summary} -> 'dungeonRuns') as witnesses(entry)
          ), '[]'::jsonb) else null end
        )`,
      }).from(activitySettlements).where(and(eq(activitySettlements.activityId, id),
        // Não misturar liquidações posteriores ao snapshot da atividade original.
        lte(activitySettlements.toMs, row.processedMs), row.finishedAt === null ? eq(activitySettlements.closing, false) : undefined))
        .orderBy(activitySettlements.toMs, activitySettlements.closing),
      potionId === undefined ? [] : this.database.db.select({ quantity: inventoryMovements.quantity })
        .from(inventoryMovements).innerJoin(economyOperations, eq(economyOperations.id, inventoryMovements.operationId))
        .where(and(eq(economyOperations.accountId, accountId), eq(economyOperations.kind, "assets"),
          eq(economyOperations.reason, "activity-reserve"), eq(economyOperations.operationKey, id),
          eq(inventoryMovements.kind, "stack"), eq(inventoryMovements.itemId, potionId))),
    ]);
    const parsed = rows.map(({ report }) => debriefSettlement.parse(report));
    const runs = parsed.flatMap(({ dungeonRuns }) => dungeonRuns ?? []);
    const terminal = runs.filter(({ outcome }) => outcome !== undefined).sort((a, b) => b.runStart - a.runStart)[0];
    const lastRun = terminal?.outcome === undefined ? null : { stage: terminal.reachedStage + 1, outcome: terminal.outcome };
    const furthestStage = parsed.reduce<number | null>((furthest, entry) => {
      const stage = (entry.clears ?? 0) > 0 ? totalStages : Math.max(entry.dungeonHighestStage ?? -1, entry.legacyStage ?? -1) + 1;
      return stage > 0 ? Math.max(furthest ?? 0, stage) : furthest;
    }, null);
    const progressComplete = furthestStage === totalStages || parsed.every(({ dungeonRuns }) => dungeonRuns !== null);
    const used = parsed.flatMap(({ consumed }) => consumed).reduce((total, { itemId, quantity }) =>
      itemId === potionId ? total + quantity : total, 0n);
    const reserved = reservations.reduce((total, { quantity }) => total - (quantity ?? 0n), 0n);
    const potions = potionId === undefined || reserved < used ? null : { reserved: reserved.toString(), used: used.toString() };
    let firstFall: DungeonDebrief["firstFall"] = null;
    const compatible = runner.versions.engineVersion === row.engineVersion && runner.versions.contentVersion === row.contentVersion
      && runner.versions.schemaVersion === row.schemaVersion;
    if (compatible) {
      const readFall = (record: EncounterRecord, scope: "last-run" | "last-encounter"): DungeonDebrief["firstFall"] => {
        try {
          const { combatants, events } = replayRunner(runner, record);
          const candidates = new Map(combatants.filter(({ side, hp }) => side === "player" && hp > 0).map((entry) => [entry.id, entry]));
          const falls = events.flatMap((event) => event.kind === "knockout" && candidates.has(event.combatantId) ? [event] : []);
          if (scope === "last-run" && falls.length === 0) return null;
          const atMs = Math.min(...falls.map((event) => event.atMs));
          const ids = new Set(falls.filter((event) => event.atMs === atMs).map((event) => event.combatantId));
          return {
            scope, stage: record.stageIndex === undefined ? null : record.stageIndex + 1,
            characters: [...candidates.values()].filter(({ id }) => ids.has(id)).map(({ id, classId, position }) =>
              ({ id, classId, ...(position === undefined ? {} : { position }) })),
          };
        } catch {
          return null;
        }
      };
      const eligible = terminal && runs.filter(({ runStart }) => runStart === terminal.runStart);
      const stages = new Set(eligible ? eligible.flatMap(({ completedStages }) => completedStages) : []);
      if (terminal && eligible && Array.from({ length: terminal.reachedStage + 1 }, (_, index) => index).every((index) => stages.has(index))) {
        if (!eligible.some(({ hasFall }) => hasFall)) firstFall = { scope: "last-run", stage: null, characters: [] };
        else {
          // Busca só a entrada privada do primeiro encontro com baixa, sem transportar todas as entradas históricas.
          const witness = sql<unknown>`(
            select entry -> 'firstFall'
            from jsonb_array_elements(${activitySettlements.summary} -> 'dungeonRuns') as witnesses(entry)
            where entry ->> 'runStart' = ${String(terminal.runStart)} and entry ? 'firstFall'
            limit 1
          )`;
          const [earliest] = await this.database.db.select({ encounter: witness }).from(activitySettlements)
            .where(and(eq(activitySettlements.activityId, id), lte(activitySettlements.toMs, row.processedMs),
              row.finishedAt === null ? eq(activitySettlements.closing, false) : undefined, sql`${witness} is not null`))
            .orderBy(activitySettlements.toMs, activitySettlements.closing).limit(1);
          const record = encounterRecord.safeParse(earliest?.encounter);
          if (record.success) firstFall = readFall(record.data, "last-run");
        }
      } else if (row.finishedAt !== null || terminal !== undefined) {
        const [latest] = await this.database.db.select({ replay: sql<unknown>`${activitySettlements.summary} -> 'replay'` })
          .from(activitySettlements).where(and(eq(activitySettlements.activityId, id),
            lte(activitySettlements.toMs, row.processedMs), row.finishedAt === null ? eq(activitySettlements.closing, false) : undefined,
            sql`${activitySettlements.summary} -> 'replay' is not null`))
          .orderBy(desc(activitySettlements.toMs)).limit(1);
        const record = encounterRecord.safeParse(latest?.replay);
        if (record.success) firstFall = readFall(record.data, "last-encounter");
      }
    }
    return { totalStages, furthestStage, progressComplete, lastRun, firstFall, potions };
  }

  /** Reproduz no servidor o último encontro concluído e gravado da atividade. */
  async replay(accountId: string, id: string) {
    const [latest] = await this.database.db.select({
      summary: activitySettlements.summary, runnerId: activities.runnerId, engineVersion: activities.engineVersion,
      contentVersion: activities.contentVersion, schemaVersion: activities.schemaVersion,
    }).from(activitySettlements).innerJoin(activities, eq(activities.id, activitySettlements.activityId))
      .where(and(eq(activities.accountId, accountId), eq(activities.id, id), sql`${activitySettlements.summary} -> 'replay' is not null`))
      .orderBy(desc(activitySettlements.toMs)).limit(1);
    if (latest === undefined) {
      const [exists] = await this.database.db.select({ id: activities.id, runnerId: activities.runnerId }).from(activities)
        .where(and(eq(activities.accountId, accountId), eq(activities.id, id)));
      if (exists === undefined) throw new NotFoundException("Atividade indisponível.");
      if (this.runners.get(exists.runnerId)?.mode === "profession") {
        throw new ConflictException("Coleta e fabricação não têm replay de combate.");
      }
      throw new NotFoundException("Nenhum encontro concluído nesta atividade ainda.");
    }
    const record = settlementSummary.parse(latest.summary).replay;
    const runner = this.runners.get(latest.runnerId);
    if (record === undefined || runner === undefined || runner.versions.engineVersion !== latest.engineVersion
      || runner.versions.contentVersion !== latest.contentVersion || runner.versions.schemaVersion !== latest.schemaVersion) {
      throw simulationFailure();
    }
    const { encounterIndex, monsterId, startedAtMs, durationMs, outcome } = record;
    const { combatants, ...trace } = replayRunner(runner, record);
    return { activityId: id, encounterIndex, monsterId, startedAtMs, durationMs, outcome, ...trace,
      combatants: combatantsWithEquipment(combatants, await readParticipants(this.database.db, id)) };
  }

  start(accountId: string, input: z.input<typeof startInput>) {
    const parsed = startInput.safeParse(input);
    if (!parsed.success) throw new BadRequestException("Parâmetros de atividade inválidos.");
    const { characterId, runnerId, operationKey, reserved } = parsed.data;
    return this.startActivity(accountId, characterId, runnerId, operationKey, reserved);
  }

  private startActivity(
    accountId: string, selection: string | TrioFormation, initialRunnerId: string, operationKey: string,
    stacks: z.output<typeof reservedStacks>, locationId?: string, threshold?: number,
  ) {
    const reserved = stacks.toSorted((a, b) => a.itemId.localeCompare(b.itemId, "en"));
    const characterId = typeof selection === "string" ? selection : selection.front;
    const formation = typeof selection === "string" ? { front: selection } : selection;
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      let runnerId = initialRunnerId;
      if (locationId !== undefined) {
        // Uma repetição HTTP após trocar o executor da localidade deve validar a mesma operação.
        const [previous] = await tx.select({ runnerId: activities.runnerId }).from(economyOperations)
          .innerJoin(activities, eq(activities.id, economyOperations.id))
          .where(and(eq(economyOperations.accountId, accountId), eq(economyOperations.kind, "activity-start"),
            eq(economyOperations.operationKey, operationKey)));
        // O ritmo faz parte da operação: a mesma chave com outro ritmo é conflito, não repetição.
        const before = previous && this.runners.get(previous.runnerId);
        if (before && before.locationId === locationId && (before.pace ?? "normal") === (this.runners.get(initialRunnerId)?.pace ?? "normal")) {
          runnerId = before.id;
        }
      }
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "activity-start", operationKey, reason: "activity-start",
        payload: {
          ...(typeof selection === "string" ? { characterId } : { formation: selection }), runnerId,
          reserved: reserved.map(({ itemId, quantity }) => [itemId, quantity.toString()]),
          ...(threshold === undefined ? {} : { potionThresholdPercent: threshold }),
        },
      });
      if (operation.repeated) {
        const [existing] = await readActivity(tx, accountId, operation.id);
        if (existing === undefined) throw simulationFailure();
        return this.project(existing, characterId);
      }

      const runner = this.runners.get(runnerId);
      if (runner === undefined) throw simulationFailure();
      if (runner.mode === "profession") throw new BadRequestException("Coleta e fabricação usam as rotas de profissões.");
      if ((runner.mode === "trio") !== (typeof selection !== "string")) {
        throw new BadRequestException("Formação incompatível com a localidade.");
      }
      const allowed = runner.reservableItems;
      if (allowed !== undefined && reserved.some(({ itemId }) => !allowed.includes(itemId))) {
        throw new BadRequestException("Item não pode ser reservado nesta atividade.");
      }
      if (threshold !== undefined && runner.potionThresholdPercent === undefined) {
        throw new BadRequestException("A localidade não aceita limiar de poção.");
      }

      const participants = [];
      for (const position of combatPosition.options) {
        const id = position === "front" ? formation.front : typeof selection === "string" ? undefined : selection[position];
        if (id === undefined) continue;
        const [character] = await tx.select().from(characters).where(activeCharacter(accountId, id));
        if (character === undefined) throw new NotFoundException("Personagem indisponível.");
        const [active] = await findParticipation(tx, accountId, id);
        if (active !== undefined) throw new ConflictException("O personagem já tem uma atividade produtiva.");
        if (runner.minimumLevel !== undefined && character.level < runner.minimumLevel) {
          const base = locationId === undefined ? undefined : this.locations.get(locationId)?.minimumLevel;
          throw new ConflictException(runner.pace !== undefined && base !== undefined && character.level >= base
            ? `Nível insuficiente para esse ritmo: exige o nível ${runner.minimumLevel}.` : "Nível insuficiente para a localidade.");
        }
        const snapshot = await readStartProfile(tx, character, runner);
        const profile: PvePartyCharacter = { ...snapshot.profile, position };
        participants.push({ ...snapshot, profile });
      }
      const [front, middle, rear] = participants;
      if (front === undefined) throw simulationFailure();
      const seed = randomBytes(32).toString("hex");
      const start = { seed, reserved, ...(threshold === undefined ? {} : { potionThresholdBps: threshold * (BPS_SCALE / 100) }) };
      let checkpoint: ReturnType<typeof startRunner>;
      if (runner.mode === "trio") {
        if (middle === undefined || rear === undefined) throw simulationFailure();
        checkpoint = startRunner(() => runner.start({ ...start, party: [front.profile, middle.profile, rear.profile] }));
      } else {
        checkpoint = startRunner(() => runner.start({ ...start, character: front.profile }));
      }
      const startedAt = new Date(this.now());
      const continuous = runner.continuous ?? false;
      const [row] = await tx.insert(activities).values({
        id: operation.id, accountId, runnerId, ...runner.versions, seed, startedAt,
        continuous, expiresAt: continuous ? null : new Date(startedAt.getTime() + offlineActivityLimitMs), checkpoint,
      }).returning();
      if (row === undefined) throw simulationFailure();
      await tx.insert(activityParticipants).values(participants.map(({ profile, equipmentAppearance }) => ({
        activityId: row.id, accountId, characterId: profile.id, position: profile.position, equipmentAppearance,
      })));

      if (reserved.length > 0) {
        await applyAssetChanges(tx, accountId, { operationKey: row.id, reason: "activity-reserve",
          stacks: reserved.map(({ itemId, quantity }) => ({ itemId, quantity: -quantity })) });
        await tx.insert(inventoryReservations).values(reserved.map(({ itemId, quantity }) => ({
          activityId: row.id, itemId, remaining: quantity,
        })));
      }
      return this.project(row, characterId);
    });
  }

  /**
   * Instante em que a parada pedida em `requestedMs` encerra a atividade. É o próprio pedido, exceto quando o executor
   * não admite corte imediato: a coleta agenda o encerramento para a fronteira do ciclo em andamento (ou o prazo), e
   * até lá a atividade segue aberta.
   */
  private stopInstant(row: ActivityRow, requestedMs: number): number {
    const runner = this.runners.get(row.runnerId);
    if (runner?.mode !== "profession" || runner.stopAtMs === undefined) return requestedMs;
    try {
      return runner.stopAtMs(row.checkpoint, requestedMs);
    } catch {
      throw simulationFailure();
    }
  }

  private requestStop(accountId: string, id: string) {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const [row] = await readActivity(tx, accountId, id);
      if (row === undefined) throw new NotFoundException("Atividade indisponível.");
      const now = this.now();
      if (row.stopMs !== null || row.finishedAt !== null) return;
      const expiry = activityExpiry(row, row.expiresAt === null ? await readPresenceEnd(tx, accountId) : null, now);
      if (expiry !== null && now >= expiry.getTime()) return;
      const requestedMs = Math.max(row.processedMs, now - row.startedAt.getTime());
      await tx.update(activities).set({ stopMs: this.stopInstant(row, requestedMs), revision: row.revision + 1 }).where(eq(activities.id, id));
    });
  }

  async stop(accountId: string, id: string) {
    await this.requestStop(accountId, id);
    return this.reconcile(accountId, id);
  }

  async reconcile(accountId: string, id: string) {
    return this.withResult(await this.settle(accountId, id));
  }

  /** Atualiza o ledger sem montar nem transferir todos os resultados acumulados da atividade. */
  async settleDrops(accountId: string, id: string): Promise<void> {
    await this.settle(accountId, id);
  }

  private readState(accountId: string, id: string) {
    return this.database.db.transaction(async (tx) => {
      const [row] = await readActivity(tx, accountId, id);
      if (row === undefined) throw new NotFoundException("Atividade indisponível.");
      const participants = await readParticipants(tx, id);
      const [front] = participants;
      if (front === undefined || participants.length !== (this.runners.get(row.runnerId)?.mode === "trio" ? 3 : 1)) {
        throw simulationFailure();
      }
      const presenceEnd = row.expiresAt === null && row.finishedAt === null ? await readPresenceEnd(tx, accountId) : null;
      return {
        ...row, characterId: front.characterId, participants, reserved: await readReservations(tx, id),
        reservedGold: await readGoldReservation(tx, id), presenceEnd,
      };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  async observe(accountId: string, id: string, watchingEncounter?: number) {
    let state = await this.readState(accountId, id);
    if (this.runners.get(state.runnerId)?.mode === "profession") {
      throw new ConflictException("Coleta e fabricação não têm cena de combate.");
    }
    // Uma retomada longa passa pela reconciliação normal em lotes antes de observar o presente.
    const now = this.now();
    const expiry = activityExpiry(state, state.presenceEnd, now);
    if (state.finishedAt === null && (now - state.startedAt.getTime() - state.processedMs > 120_000
      || (expiry !== null && now >= expiry.getTime()))) {
      await this.settle(accountId, id);
      state = await this.readState(accountId, id);
    }
    const elapsed = Math.max(state.processedMs, now - state.startedAt.getTime());
    if (state.finishedAt !== null || state.stopMs !== null) return { phase: "finished" } as const;
    const runner = this.runners.get(state.runnerId);
    if (!runner?.observe || runner.versions.engineVersion !== state.engineVersion
      || runner.versions.contentVersion !== state.contentVersion || runner.versions.schemaVersion !== state.schemaVersion) {
      throw simulationFailure();
    }
    try {
      const watching = runner.mode === "trio" ? undefined : watchingEncounter;
      let scene = runner.observe(state.checkpoint, elapsed, state.reserved, watching);
      // Outra consulta pode ter liquidado N antes deste poll. O checkpoint já está em N+1;
      // recupere somente o último testemunho recente da própria atividade, nunca um KO presumido.
      if (watching !== undefined && elapsed - state.processedMs <= watchedFinisherWindowMs
        && (scene.phase !== "combat" || scene.encounter.encounterIndex === watching + 1)) {
        const [latest] = await this.database.db.select({ replay: sql<unknown>`${activitySettlements.summary} -> 'replay'` })
          .from(activitySettlements).where(and(eq(activitySettlements.activityId, id),
            lte(activitySettlements.toMs, state.processedMs), gte(activitySettlements.toMs, elapsed - watchedFinisherWindowMs),
            sql`${activitySettlements.summary} -> 'replay' is not null`))
          .orderBy(desc(activitySettlements.toMs)).limit(1);
        const record = encounterRecord.safeParse(latest?.replay);
        if (record.success && isWatchedFinisher(record.data, elapsed, watching)) {
          const { encounterIndex, monsterId, startedAtMs, durationMs } = record.data;
          scene = { phase: "combat", encounter: encounterScene.parse({ encounterIndex, monsterId, startedAtMs, durationMs, completed: true,
            ...replayRunner(runner, record.data) }) };
        }
      }
      if (scene.phase === "combat") {
        const combatants = combatantsWithEquipment(scene.encounter.combatants, state.participants);
        return { ...scene, encounter: { ...scene.encounter, combatants } };
      }
      const { data } = equipmentAppearance.safeParse(state.participants[0]?.equipmentAppearance);
      return scene.phase === "finished" || data === undefined ? scene : { ...scene, equipmentAppearance: data };
    } catch {
      throw simulationFailure();
    }
  }

  private async settle(accountId: string, id: string) {
    const horizon = this.now();
    let conflicts = 0;
    let previousCursor = -1;
    for (;;) {
      const state = await this.readState(accountId, id);
      if (state.processedMs > previousCursor) conflicts = 0;
      previousCursor = state.processedMs;

      const startedAt = state.startedAt.getTime();
      const expiry = activityExpiry(state, state.presenceEnd, horizon);
      const cutoff = activityCutoff(state, expiry);
      // Uma parada imediata fecha no instante gravado, mesmo que outro relógio a tenha registrado à frente deste. Só a
      // parada agendada (coleta) pode estar no futuro: até lá se liquida apenas o que o relógio já alcançou.
      const target = state.stopMs !== null && !defersStop(this.runners.get(state.runnerId))
        ? state.stopMs
        : Math.min(Math.max(horizon - startedAt, state.processedMs), cutoff ?? Infinity);
      const toMs = Math.min(target, state.processedMs + batchDurationMs);
      const closing = toMs === cutoff;
      if (state.finishedAt !== null || (toMs <= state.processedMs && !closing)) return this.project(state, state.characterId);
      if (conflicts >= conflictLimit) throw simulationFailure();

      const runner = this.runners.get(state.runnerId);
      if (runner === undefined || runner.versions.engineVersion !== state.engineVersion
        || runner.versions.contentVersion !== state.contentVersion || runner.versions.schemaVersion !== state.schemaVersion) {
        throw simulationFailure();
      }
      const batch = advanceRunner(runner, {
        checkpoint: state.checkpoint, seed: state.seed, fromMs: state.processedMs, toMs, closing, reserved: state.reserved,
      });
      const { endedAtMs } = batch;
      if (endedAtMs !== undefined && (endedAtMs < state.processedMs || endedAtMs > toMs)) throw simulationFailure();
      // Uma regra do jogo pode encerrar a atividade antes do prazo; o corte passa a ser o instante do encerramento.
      const settledMs = endedAtMs ?? toMs;
      const finishing = closing || endedAtMs !== undefined;
      const expired = closing && state.stopMs === null && settledMs === cutoff;
      const expiresAt = expired ? expiry : state.expiresAt;
      const endReason: ActivityRow["endReason"] = batch.endReason ?? (expired
        ? state.continuous ? "offline-limit" : runner.mode === "trio" ? "time-limit" : null
        : finishing && state.stopMs !== null ? "stopped" : null);
      const applied = await this.database.db.transaction(async (tx) => {
        await lockEconomyAccount(tx, accountId);
        if (state.expiresAt === null && state.stopMs === null) {
          const currentExpiry = activityExpiry(state, await readPresenceEnd(tx, accountId), horizon);
          const currentCutoff = currentExpiry === null ? Infinity : currentExpiry.getTime() - startedAt;
          if (closing ? currentCutoff !== toMs : toMs >= currentCutoff) return null;
        }
        const recordedAt = new Date(this.now());
        const finishedAt = finishing ? new Date(Math.max(recordedAt.getTime(), startedAt + settledMs)) : null;
        const closingState = { finishedAt, expiresAt, endReason };
        // O tipo do lote precisa corresponder ao do executor; qualquer divergência é falha técnica, sem efeitos.
        if (isProfessionBatch(batch)) {
          if (runner.mode !== "profession") throw simulationFailure();
          return settleProfessionBatch(tx, state, runner, settledMs, batch, closingState, recordedAt);
        }
        if (runner.mode === "profession") throw simulationFailure();
        return settleBatch(tx, state, settledMs, batch, closingState, recordedAt);
      });
      if (applied === null) conflicts += 1;
      else if (finishing || toMs === target) return this.project(applied, state.characterId);
    }
  }

  async mutateCharacter<T>(
    accountId: string, characterId: string,
    change: (tx: DatabaseTransaction, requireInactive: (scope?: InactiveScope) => Promise<void>) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < conflictLimit; attempt += 1) {
      try {
        return await this.database.db.transaction(async (tx) => {
          await lockEconomyAccount(tx, accountId);
          // Equipamento, atributos e habilidades não afetam coleta nem fabricação; só a exclusão as encerra (`any`).
          return change(tx, async (scope = "combat") => {
            const [active] = await findParticipation(tx, accountId, characterId);
            if (active === undefined) return;
            const runner = this.runners.get(active.runnerId);
            if (runner?.mode === "profession" && scope === "combat") return;
            // A coleta nunca é cortada no meio do ciclo: a exclusão só vale depois do encerramento agendado ou do prazo.
            if (defersStop(runner)) {
              const now = this.now();
              const cutoff = activityCutoff(active, activityExpiry(active, null, now));
              if (cutoff === null || now - active.startedAt.getTime() < cutoff) {
                throw new ConflictException("Encerre a coleta e aguarde o fim do ciclo atual antes de excluir o personagem.");
              }
              throw new ActiveParticipation(active.activityId, false);
            }
            throw new ActiveParticipation(active.activityId);
          });
        });
      } catch (error) {
        if (!(error instanceof ActiveParticipation)) throw error;
        if (error.stop) await this.requestStop(accountId, error.activityId);
        await this.settle(accountId, error.activityId);
      }
    }
    throw simulationFailure();
  }
}
