import { randomBytes } from "node:crypto";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { activeCharacter } from "../characters/active-character.js";
import { allocatedPoints, readCombatWeapon } from "../characters/combat-profile.js";
import type { DatabaseService, DatabaseTransaction } from "../db/database.service.js";
import { activities, activityDurationMs, activityParticipants, characterResources, characters, inventoryReservations } from "../db/schema.js";
import { applyAssetChanges } from "../economy/asset-changes.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";
import { type ActivityRunner, advanceRunner, simulationFailure, startRunner } from "./activity-runner.js";
import { type ActivityRow, readReservations, settleBatch } from "./activity-settlement.js";

const batchDurationMs = 15 * 60_000;
const conflictLimit = 8;

const startInput = z.strictObject({
  characterId: z.uuidv7().transform((value) => value.toLowerCase()),
  runnerId: z.string().min(1),
  operationKey: z.uuid().transform((value) => value.toLowerCase()),
  reserved: z.array(z.strictObject({
    itemId: z.string().min(1), quantity: z.bigint().positive().max(9_223_372_036_854_775_807n),
  })).default([]).refine((entries) => new Set(entries.map(({ itemId }) => itemId)).size === entries.length),
});

export interface ActivityRuntime {
  readonly runners: readonly ActivityRunner[];
  readonly now?: () => number;
}

class ActiveParticipation extends Error {
  constructor(readonly activityId: string) { super("Atividade produtiva em andamento."); }
}

function projectActivity({ id, startedAt, expiresAt, processedMs, stopMs, finishedAt }: ActivityRow, characterId: string) {
  return { id, characterId, startedAt, expiresAt, processedMs, stopMs, finishedAt };
}

function findParticipation(tx: DatabaseTransaction, accountId: string, characterId: string) {
  return tx.select({ activityId: activityParticipants.activityId }).from(activityParticipants).where(and(
    eq(activityParticipants.accountId, accountId), eq(activityParticipants.characterId, characterId),
    isNull(activityParticipants.releasedAt),
  ));
}

function readActivity(tx: DatabaseTransaction, accountId: string, id: string) {
  return tx.select({ row: activities, characterId: activityParticipants.characterId }).from(activities)
    .innerJoin(activityParticipants, eq(activities.id, activityParticipants.activityId))
    .where(and(eq(activities.accountId, accountId), eq(activities.id, id)));
}

export class ActivitiesService {
  private readonly now: () => number;
  private readonly runners = new Map<string, ActivityRunner>();

  constructor(private readonly database: DatabaseService, runtime: ActivityRuntime) {
    this.now = runtime.now ?? Date.now;
    for (const runner of runtime.runners) {
      if (this.runners.has(runner.id)) throw new Error("Executor de atividade já registrado.");
      this.runners.set(runner.id, runner);
    }
  }

  start(accountId: string, input: z.input<typeof startInput>) {
    const parsed = startInput.safeParse(input);
    if (!parsed.success) throw new BadRequestException("Parâmetros de atividade inválidos.");
    const { characterId, runnerId, operationKey } = parsed.data;
    const reserved = parsed.data.reserved.toSorted((a, b) => a.itemId.localeCompare(b.itemId, "en"));
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "activity-start", operationKey, reason: "activity-start",
        payload: { characterId, runnerId, reserved: reserved.map(({ itemId, quantity }) => [itemId, quantity.toString()]) },
      });
      if (operation.repeated) {
        const [existing] = await readActivity(tx, accountId, operation.id);
        if (existing === undefined) throw simulationFailure();
        return projectActivity(existing.row, characterId);
      }

      const [character] = await tx.select().from(characters).where(activeCharacter(accountId, characterId));
      if (character === undefined) throw new NotFoundException("Personagem indisponível.");
      const [active] = await findParticipation(tx, accountId, characterId);
      if (active !== undefined) throw new ConflictException("O personagem já tem uma atividade produtiva.");
      const runner = this.runners.get(runnerId);
      if (runner === undefined) throw simulationFailure();

      const [resources] = await tx.select({ hp: characterResources.hp, mp: characterResources.mp })
        .from(characterResources).where(eq(characterResources.characterId, characterId));
      const weaponId = await readCombatWeapon(tx, characterId, character.classId);
      const seed = randomBytes(32).toString("hex");
      const checkpoint = startRunner(runner, {
        seed, reserved, character: {
          id: characterId, classId: character.classId, level: character.level, experience: character.experience,
          allocated: allocatedPoints(character), resources: resources ?? null, weaponId,
        },
      });
      const startedAt = new Date(this.now());
      const [row] = await tx.insert(activities).values({
        id: operation.id, accountId, runnerId, ...runner.versions, seed, startedAt,
        expiresAt: new Date(startedAt.getTime() + activityDurationMs), checkpoint,
      }).returning();
      if (row === undefined) throw simulationFailure();
      await tx.insert(activityParticipants).values({ activityId: row.id, accountId, characterId });

      if (reserved.length > 0) {
        await applyAssetChanges(tx, accountId, { operationKey: row.id, reason: "activity-reserve",
          stacks: reserved.map(({ itemId, quantity }) => ({ itemId, quantity: -quantity })) });
        await tx.insert(inventoryReservations).values(reserved.map(({ itemId, quantity }) => ({
          activityId: row.id, itemId, remaining: quantity,
        })));
      }
      return projectActivity(row, characterId);
    });
  }

  private requestStop(accountId: string, id: string) {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const [current] = await readActivity(tx, accountId, id);
      if (current === undefined) throw new NotFoundException("Atividade indisponível.");
      const { row } = current;
      const now = this.now();
      if (row.stopMs !== null || row.finishedAt !== null || now >= row.expiresAt.getTime()) return;
      const stopMs = Math.max(row.processedMs, now - row.startedAt.getTime());
      await tx.update(activities).set({ stopMs, revision: row.revision + 1 }).where(eq(activities.id, id));
    });
  }

  async stop(accountId: string, id: string) {
    await this.requestStop(accountId, id);
    return this.reconcile(accountId, id);
  }

  async reconcile(accountId: string, id: string) {
    const horizon = this.now();
    const attemptLimit = Math.ceil(activityDurationMs / batchDurationMs) + conflictLimit;
    for (let attempt = 0; attempt < attemptLimit; attempt += 1) {
      const state = await this.database.db.transaction(async (tx) => {
        const [current] = await readActivity(tx, accountId, id);
        if (current === undefined) throw new NotFoundException("Atividade indisponível.");
        return { ...current.row, characterId: current.characterId, reserved: await readReservations(tx, id) };
      }, { isolationLevel: "repeatable read", accessMode: "read only" });

      const cutoff = state.stopMs ?? activityDurationMs;
      const target = state.stopMs ?? Math.min(horizon - state.startedAt.getTime(), cutoff);
      const toMs = Math.min(target, state.processedMs + batchDurationMs);
      const closing = toMs === cutoff;
      if (state.finishedAt !== null || (toMs <= state.processedMs && !closing)) return projectActivity(state, state.characterId);

      const runner = this.runners.get(state.runnerId);
      if (runner === undefined || runner.versions.engineVersion !== state.engineVersion
        || runner.versions.contentVersion !== state.contentVersion || runner.versions.schemaVersion !== state.schemaVersion) {
        throw simulationFailure();
      }
      const batch = advanceRunner(runner, {
        checkpoint: state.checkpoint, seed: state.seed, fromMs: state.processedMs, toMs, closing, reserved: state.reserved,
      });
      const finishedAt = closing ? new Date(Math.max(this.now(), state.startedAt.getTime() + toMs)) : null;
      const applied = await this.database.db.transaction(async (tx) => {
        await lockEconomyAccount(tx, accountId);
        return settleBatch(tx, state, toMs, batch, finishedAt);
      });
      if (applied && toMs === target) {
        return projectActivity({ ...state, processedMs: toMs, finishedAt }, state.characterId);
      }
    }
    throw simulationFailure();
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
        await this.stop(accountId, error.activityId);
      }
    }
    throw simulationFailure();
  }
}
