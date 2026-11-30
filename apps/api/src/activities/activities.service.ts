import { randomBytes } from "node:crypto";
import { equipmentAppearance, offlineActivityLimitMs, type ReplayCombatant } from "@medieval-rpg/contracts";
import { rankSkillLoadout } from "@medieval-rpg/game-engine";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { and, desc, eq, gte, inArray, isNull, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { readPresenceEnd } from "../auth/presence.service.js";
import { activeCharacter } from "../characters/active-character.js";
import { readBuild, readLearnedSkills, readLoadout } from "../characters/character-skill-loadout.js";
import { allocatedPoints, readCombatProfile } from "../characters/combat-profile.js";
import type { DatabaseService, DatabaseTransaction } from "../db/database.service.js";
import {
  accounts, activities, activityParticipants, activitySettlements, characterResources, characters, economyOperations, inventoryReservations,
} from "../db/schema.js";
import { applyAssetChanges } from "../economy/asset-changes.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";
import { ResultAccumulator, settlementSummary } from "./activity-results.js";
import { type ActivityRunner, advanceRunner, replayRunner, simulationFailure, startRunner } from "./activity-runner.js";
import { type ActivityRow, readReservations, settleBatch } from "./activity-settlement.js";

const batchDurationMs = 15 * 60_000;
const conflictLimit = 8;
/** O relatório cobre no máximo os últimos 30 dias; um `since` anterior é limitado a esse início. */
const reportWindowMs = 30 * 24 * 60 * 60_000;

/** Resumo sem o registro de replay, que carrega a entrada completa do encontro e só o replay consulta. */
const summaryWithoutReplay = sql<unknown>`${activitySettlements.summary} - 'replay'`;

const reservedStacks = z.array(z.strictObject({
  itemId: z.string().min(1), quantity: z.bigint().positive().max(9_223_372_036_854_775_807n),
})).default([]).refine((entries) => new Set(entries.map(({ itemId }) => itemId)).size === entries.length);

const locationStartInput = z.strictObject({
  characterId: z.uuidv7().transform((value) => value.toLowerCase()),
  locationId: z.string().min(1),
  operationKey: z.uuid().transform((value) => value.toLowerCase()),
  reserved: reservedStacks,
});

const startInput = z.strictObject({
  characterId: z.uuidv7().transform((value) => value.toLowerCase()),
  runnerId: z.string().min(1),
  operationKey: z.uuid().transform((value) => value.toLowerCase()),
  reserved: reservedStacks,
});

export interface ActivityRuntime {
  readonly runners: readonly ActivityRunner[];
  readonly now?: () => number;
}

class ActiveParticipation extends Error {
  constructor(readonly activityId: string) { super("Atividade produtiva em andamento."); }
}


function findParticipation(tx: DatabaseTransaction, accountId: string, characterId: string) {
  return tx.select({ activityId: activityParticipants.activityId }).from(activityParticipants).where(and(
    eq(activityParticipants.accountId, accountId), eq(activityParticipants.characterId, characterId),
    isNull(activityParticipants.releasedAt),
  ));
}

function readActivity(tx: DatabaseTransaction, accountId: string, id: string) {
  return tx.select({
    row: activities, characterId: activityParticipants.characterId, appearance: activityParticipants.equipmentAppearance,
  }).from(activities)
    .innerJoin(activityParticipants, eq(activities.id, activityParticipants.activityId))
    .where(and(eq(activities.accountId, accountId), eq(activities.id, id)));
}

function combatantsWithEquipment(combatants: readonly ReplayCombatant[], characterId: string, snapshot: unknown) {
  const { data } = equipmentAppearance.safeParse(snapshot);
  return combatants.map((fighter) => fighter.id === characterId && data !== undefined
    ? { ...fighter, equipmentAppearance: data }
    : fighter);
}

function activityExpiry(row: ActivityRow, presenceEnd: Date | null, now: number): Date | null {
  if (row.expiresAt !== null) return row.expiresAt;
  const lastEnd = presenceEnd?.getTime() ?? row.startedAt.getTime();
  if (lastEnd > now) return null;
  return new Date(Math.max(row.startedAt.getTime(), lastEnd) + offlineActivityLimitMs);
}

export class ActivitiesService {
  private readonly now: () => number;
  private readonly runners = new Map<string, ActivityRunner>();
  private readonly locations = new Map<string, ActivityRunner>();

  constructor(private readonly database: DatabaseService, runtime: ActivityRuntime) {
    this.now = runtime.now ?? Date.now;
    for (const runner of runtime.runners) {
      if (this.runners.has(runner.id)) throw new Error("Executor de atividade já registrado.");
      this.runners.set(runner.id, runner);
      if (runner.locationId !== undefined) this.locations.set(runner.locationId, runner);
    }
  }

  private project(
    { id, runnerId, startedAt, expiresAt, processedMs, stopMs, finishedAt, endReason }: ActivityRow, characterId: string,
  ) {
    const locationId = this.runners.get(runnerId)?.locationId ?? null;
    return { id, characterId, runnerId, locationId, startedAt, expiresAt, processedMs, stopMs, finishedAt, endReason };
  }

  /** Localidades com executor registrado e seus requisitos públicos. */
  listLocations() {
    return [...this.locations].map(([id, runner]) => ({
      id, mode: "solo" as const, minimumLevel: runner.minimumLevel ?? 1, reservableItems: [...(runner.reservableItems ?? [])],
    }));
  }

  private async withResults<T extends { id: string }>(projections: readonly T[]) {
    const rows = projections.length === 0 ? [] : await this.database.db.select({
      activityId: activitySettlements.activityId, summary: summaryWithoutReplay,
    }).from(activitySettlements).where(inArray(activitySettlements.activityId, projections.map(({ id }) => id)));
    const results = new Map<string, ResultAccumulator>();
    for (const { activityId, summary } of rows) {
      const result = results.get(activityId) ?? new ResultAccumulator();
      result.add(settlementSummary.parse(summary));
      results.set(activityId, result);
    }
    return projections.map((projection) => ({ ...projection, result: (results.get(projection.id) ?? new ResultAccumulator()).toJSON() }));
  }

  private async withResult<T extends { id: string }>(projection: T) {
    const [withResult] = await this.withResults([projection]);
    if (withResult === undefined) throw simulationFailure();
    return withResult;
  }

  /** Inicia a atividade pelo executor atual da localidade. */
  async startAtLocation(accountId: string, input: z.input<typeof locationStartInput>) {
    const parsed = locationStartInput.safeParse(input);
    if (!parsed.success) throw new BadRequestException("Parâmetros de atividade inválidos.");
    const { locationId, ...rest } = parsed.data;
    const runner = this.locations.get(locationId);
    if (runner === undefined) throw new NotFoundException("Localidade indisponível.");
    return this.withResult(await this.start(accountId, { ...rest, runnerId: runner.id }, locationId));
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
      }).from(activitySettlements)
        .innerJoin(activities, eq(activities.id, activitySettlements.activityId))
        .innerJoin(activityParticipants, eq(activityParticipants.activityId, activities.id))
        .where(and(eq(activities.accountId, accountId), gte(activitySettlements.createdAt, since),
          lt(activitySettlements.createdAt, generatedAt)))
        .orderBy(activitySettlements.createdAt);
      const characters = new Map<string, { result: ResultAccumulator; finishedActivities: number }>();
      for (const { summary, closing, characterId } of settlements) {
        const entry = characters.get(characterId) ?? { result: new ResultAccumulator(), finishedActivities: 0 };
        entry.result.add(settlementSummary.parse(summary));
        if (closing) entry.finishedActivities += 1;
        characters.set(characterId, entry);
      }
      return {
        since: since.toISOString(),
        generatedAt: generatedAt.toISOString(),
        characters: [...characters].map(([characterId, { result, finishedActivities }]) => ({
          characterId, ...result.toJSON(), finishedActivities,
        })),
      };
    });
  }

  /** Reproduz no servidor o último encontro concluído e gravado da atividade. */
  async replay(accountId: string, id: string) {
    const [latest] = await this.database.db.select({
      summary: activitySettlements.summary, runnerId: activities.runnerId, engineVersion: activities.engineVersion,
      contentVersion: activities.contentVersion, schemaVersion: activities.schemaVersion,
      characterId: activityParticipants.characterId, appearance: activityParticipants.equipmentAppearance,
    }).from(activitySettlements).innerJoin(activities, eq(activities.id, activitySettlements.activityId))
      .innerJoin(activityParticipants, eq(activities.id, activityParticipants.activityId))
      .where(and(eq(activities.accountId, accountId), eq(activities.id, id), sql`${activitySettlements.summary} -> 'replay' is not null`))
      .orderBy(desc(activitySettlements.toMs)).limit(1);
    if (latest === undefined) {
      const [exists] = await this.database.db.select({ id: activities.id }).from(activities)
        .where(and(eq(activities.accountId, accountId), eq(activities.id, id)));
      if (exists === undefined) throw new NotFoundException("Atividade indisponível.");
      throw new NotFoundException("Nenhum encontro concluído nesta atividade ainda.");
    }
    const record = settlementSummary.parse(latest.summary).replay;
    const runner = this.runners.get(latest.runnerId);
    if (record === undefined || runner === undefined || runner.versions.engineVersion !== latest.engineVersion
      || runner.versions.contentVersion !== latest.contentVersion || runner.versions.schemaVersion !== latest.schemaVersion) {
      throw simulationFailure();
    }
    const { encounterIndex, monsterId, startedAtMs, durationMs, outcome } = record;
    const { combatants, events } = replayRunner(runner, record);
    return { activityId: id, encounterIndex, monsterId, startedAtMs, durationMs, outcome, events,
      combatants: combatantsWithEquipment(combatants, latest.characterId, latest.appearance) };
  }

  start(accountId: string, input: z.input<typeof startInput>, locationId?: string) {
    const parsed = startInput.safeParse(input);
    if (!parsed.success) throw new BadRequestException("Parâmetros de atividade inválidos.");
    const { characterId, operationKey } = parsed.data;
    const reserved = parsed.data.reserved.toSorted((a, b) => a.itemId.localeCompare(b.itemId, "en"));
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      let runnerId = parsed.data.runnerId;
      if (locationId !== undefined) {
        // Uma repetição HTTP após trocar o executor da localidade deve validar a mesma operação.
        const [previous] = await tx.select({ runnerId: activities.runnerId }).from(economyOperations)
          .innerJoin(activities, eq(activities.id, economyOperations.id))
          .where(and(eq(economyOperations.accountId, accountId), eq(economyOperations.kind, "activity-start"),
            eq(economyOperations.operationKey, operationKey)));
        if (previous && this.runners.get(previous.runnerId)?.locationId === locationId) runnerId = previous.runnerId;
      }
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "activity-start", operationKey, reason: "activity-start",
        payload: { characterId, runnerId, reserved: reserved.map(({ itemId, quantity }) => [itemId, quantity.toString()]) },
      });
      if (operation.repeated) {
        const [existing] = await readActivity(tx, accountId, operation.id);
        if (existing === undefined) throw simulationFailure();
        return this.project(existing.row, characterId);
      }

      const [character] = await tx.select().from(characters).where(activeCharacter(accountId, characterId));
      if (character === undefined) throw new NotFoundException("Personagem indisponível.");
      const [active] = await findParticipation(tx, accountId, characterId);
      if (active !== undefined) throw new ConflictException("O personagem já tem uma atividade produtiva.");
      const runner = this.runners.get(runnerId);
      if (runner === undefined) throw simulationFailure();
      if (runner.minimumLevel !== undefined && character.level < runner.minimumLevel) {
        throw new ConflictException("Nível insuficiente para a localidade.");
      }
      const allowed = runner.reservableItems;
      if (allowed !== undefined && reserved.some(({ itemId }) => !allowed.includes(itemId))) {
        throw new BadRequestException("Item não pode ser reservado nesta atividade.");
      }

      const [resources] = await tx.select({ hp: characterResources.hp, mp: characterResources.mp })
        .from(characterResources).where(eq(characterResources.characterId, characterId));
      const { weaponId, modifiers, equipmentAppearance } = await readCombatProfile(tx, characterId, character.classId);
      const skillLoadout = runner.characterSkills
        ? rankSkillLoadout(readLoadout(await readBuild(tx, characterId, "pve")), await readLearnedSkills(tx, characterId))
        : undefined;
      const seed = randomBytes(32).toString("hex");
      const checkpoint = startRunner(runner, {
        seed, reserved, character: {
          id: characterId, classId: character.classId, level: character.level, experience: character.experience,
          allocated: allocatedPoints(character), resources: resources ?? null, weaponId, modifiers,
          ...(skillLoadout === undefined ? {} : { skillLoadout }),
        },
      });
      const startedAt = new Date(this.now());
      const continuous = runner.continuous ?? false;
      const [row] = await tx.insert(activities).values({
        id: operation.id, accountId, runnerId, ...runner.versions, seed, startedAt,
        continuous, expiresAt: continuous ? null : new Date(startedAt.getTime() + offlineActivityLimitMs), checkpoint,
      }).returning();
      if (row === undefined) throw simulationFailure();
      await tx.insert(activityParticipants).values({ activityId: row.id, accountId, characterId, equipmentAppearance });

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

  private requestStop(accountId: string, id: string) {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const [current] = await readActivity(tx, accountId, id);
      if (current === undefined) throw new NotFoundException("Atividade indisponível.");
      const { row } = current;
      const now = this.now();
      if (row.stopMs !== null || row.finishedAt !== null) return;
      const expiry = activityExpiry(row, row.expiresAt === null ? await readPresenceEnd(tx, accountId) : null, now);
      if (expiry !== null && now >= expiry.getTime()) return;
      const stopMs = Math.max(row.processedMs, now - row.startedAt.getTime());
      await tx.update(activities).set({ stopMs, revision: row.revision + 1 }).where(eq(activities.id, id));
    });
  }

  async stop(accountId: string, id: string) {
    await this.requestStop(accountId, id);
    return this.reconcile(accountId, id);
  }

  async reconcile(accountId: string, id: string) {
    return this.withResult(await this.settle(accountId, id));
  }

  private readState(accountId: string, id: string) {
    return this.database.db.transaction(async (tx) => {
      const [current] = await readActivity(tx, accountId, id);
      if (current === undefined) throw new NotFoundException("Atividade indisponível.");
      const presenceEnd = current.row.expiresAt === null && current.row.finishedAt === null ? await readPresenceEnd(tx, accountId) : null;
      return { ...current.row, characterId: current.characterId, appearance: current.appearance,
        reserved: await readReservations(tx, id), presenceEnd };
    }, { isolationLevel: "repeatable read", accessMode: "read only" });
  }

  async observe(accountId: string, id: string) {
    let state = await this.readState(accountId, id);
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
      const scene = runner.observe(state.checkpoint, elapsed, state.reserved);
      if (scene.phase === "combat") {
        const combatants = combatantsWithEquipment(scene.encounter.combatants, state.characterId, state.appearance);
        return { ...scene, encounter: { ...scene.encounter, combatants } };
      }
      const { data } = equipmentAppearance.safeParse(state.appearance);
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
      const cutoff = state.stopMs ?? (expiry === null ? null : expiry.getTime() - startedAt);
      const target = state.stopMs ?? Math.min(horizon - startedAt, cutoff ?? Infinity);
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
      const endReason = batch.endReason ?? (state.continuous && expired ? "offline-limit" : finishing && state.stopMs !== null ? "stopped" : null);
      const applied = await this.database.db.transaction(async (tx) => {
        await lockEconomyAccount(tx, accountId);
        if (state.expiresAt === null && state.stopMs === null) {
          const currentExpiry = activityExpiry(state, await readPresenceEnd(tx, accountId), horizon);
          const currentCutoff = currentExpiry === null ? Infinity : currentExpiry.getTime() - startedAt;
          if (closing ? currentCutoff !== toMs : toMs >= currentCutoff) return null;
        }
        const recordedAt = new Date(this.now());
        const finishedAt = finishing ? new Date(Math.max(recordedAt.getTime(), startedAt + settledMs)) : null;
        return settleBatch(tx, state, settledMs, batch, { finishedAt, expiresAt, endReason }, recordedAt);
      });
      if (applied === null) conflicts += 1;
      else if (finishing || toMs === target) return this.project(applied, state.characterId);
    }
  }

  async mutateCharacter<T>(
    accountId: string, characterId: string,
    change: (tx: DatabaseTransaction, requireInactive: () => Promise<void>) => Promise<T>,
  ): Promise<T> {
    for (let attempt = 0; attempt < conflictLimit; attempt += 1) {
      try {
        return await this.database.db.transaction(async (tx) => {
          await lockEconomyAccount(tx, accountId);
          return change(tx, async () => {
            const [active] = await findParticipation(tx, accountId, characterId);
            if (active !== undefined) throw new ActiveParticipation(active.activityId);
          });
        });
      } catch (error) {
        if (!(error instanceof ActiveParticipation)) throw error;
        await this.requestStop(accountId, error.activityId);
        await this.settle(accountId, error.activityId);
      }
    }
    throw simulationFailure();
  }
}
