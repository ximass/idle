import { BadRequestException, ConflictException } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import { activeCharacter } from "../characters/active-character.js";
import type { DatabaseTransaction } from "../db/database.service.js";
import {
  activities, activityParticipants, activitySettlements, characterResources, characters, inventoryReservations,
} from "../db/schema.js";
import { applyAssetChanges } from "../economy/asset-changes.js";
import { type ActivityBatchResult, type ActivityStack, simulationFailure } from "./activity-runner.js";

export type ActivityRow = typeof activities.$inferSelect;
export type ActivityState = ActivityRow & { characterId: string; reserved: ActivityStack[] };

export function readReservations(tx: DatabaseTransaction, id: string) {
  return tx.select({ itemId: inventoryReservations.itemId, quantity: inventoryReservations.remaining })
    .from(inventoryReservations).where(eq(inventoryReservations.activityId, id)).orderBy(inventoryReservations.itemId);
}

/**
 * `recordedAt` vem do relógio do serviço e deve ser lido com o lock da conta já adquirido e mantido até
 * o commit: o relatório offline depende disso para não pular liquidações. Devolve `null` quando o estado
 * lido ficou obsoleto; senão, a atividade atualizada.
 */
export async function settleBatch(
  tx: DatabaseTransaction, state: ActivityState, toMs: number, batch: ActivityBatchResult,
  { finishedAt, expiresAt, endReason }: Pick<ActivityRow, "finishedAt" | "expiresAt" | "endReason">,
  recordedAt: Date,
): Promise<ActivityRow | null> {
  const [current] = await tx.select({
    revision: activities.revision, processedMs: activities.processedMs, characterId: activityParticipants.characterId,
  }).from(activities).innerJoin(activityParticipants, eq(activities.id, activityParticipants.activityId))
    .where(and(eq(activities.id, state.id), eq(activities.accountId, state.accountId),
      isNull(activities.finishedAt), isNull(activityParticipants.releasedAt)));
  if (current?.revision !== state.revision || current.processedMs !== state.processedMs
    || current.characterId !== state.characterId) return null;

  const reserved = await readReservations(tx, state.id);
  if (reserved.length !== state.reserved.length || reserved.some((entry, index) => {
    const previous = state.reserved[index];
    return entry.itemId !== previous?.itemId || entry.quantity !== previous.quantity;
  })) return null;

  const consumed = new Map(batch.consumed.map(({ itemId, quantity }) => [itemId, quantity]));
  const returned: ActivityStack[] = [];
  for (const { itemId, quantity } of reserved) {
    const remaining = quantity - (consumed.get(itemId) ?? 0n);
    if (remaining < 0n) throw simulationFailure();
    consumed.delete(itemId);
    if (finishedAt !== null && remaining > 0n) returned.push({ itemId, quantity: remaining });
    const next = finishedAt === null ? remaining : 0n;
    if (next !== quantity) {
      await tx.update(inventoryReservations).set({ remaining: next }).where(and(
        eq(inventoryReservations.activityId, state.id), eq(inventoryReservations.itemId, itemId),
      ));
    }
  }
  if (consumed.size > 0) throw simulationFailure();

  // O nível só avança; a progressão obtida no lote vale para os encontros seguintes do próprio executor.
  const level = batch.level === undefined ? {} : { level: sql`greatest(${characters.level}, ${batch.level})` };
  const [character] = await tx.update(characters).set({
    experience: sql`${characters.experience} + ${batch.experience}`, ...level, updatedAt: sql`now()`,
  }).where(and(activeCharacter(state.accountId, state.characterId),
    sql`${characters.experience} <= ${9_223_372_036_854_775_807n - batch.experience}`,
  )).returning({ id: characters.id });
  if (character === undefined) throw simulationFailure();
  await tx.insert(characterResources).values({ characterId: character.id, ...batch.resources })
    .onConflictDoUpdate({ target: characterResources.characterId, set: batch.resources });

  const decimalStacks = (entries: ActivityStack[]) => entries.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() }));
  const [settlement] = await tx.insert(activitySettlements).values({
    activityId: state.id, fromMs: state.processedMs, toMs, closing: finishedAt !== null, createdAt: recordedAt,
    summary: {
      experience: batch.experience.toString(), gold: batch.gold.toString(), loot: decimalStacks(batch.loot),
      equipmentGrants: batch.equipmentGrants, consumed: decimalStacks(batch.consumed), returned: decimalStacks(returned),
      ...(batch.level === undefined ? {} : { level: batch.level }),
      ...(batch.totals === undefined ? {} : { totals: batch.totals }),
      ...(batch.lastEncounter ? { replay: batch.lastEncounter } : {}),
    },
  }).returning({ id: activitySettlements.id });
  if (settlement === undefined) throw new Error("Falha ao registrar liquidação da atividade.");

  const stacks = new Map(batch.loot.map(({ itemId, quantity }) => [itemId, quantity]));
  for (const { itemId, quantity } of returned) stacks.set(itemId, (stacks.get(itemId) ?? 0n) + quantity);
  if (batch.gold > 0n || stacks.size > 0 || batch.equipmentGrants.length > 0) {
    try {
      await applyAssetChanges(tx, state.accountId, {
        operationKey: settlement.id, reason: "activity-settlement", gold: batch.gold,
        stacks: Array.from(stacks, ([itemId, quantity]) => ({ itemId, quantity })), equipmentGrants: batch.equipmentGrants,
      });
    } catch (error) {
      if (error instanceof BadRequestException || error instanceof ConflictException) throw simulationFailure();
      throw error;
    }
  }
  if (finishedAt !== null) {
    await tx.update(activityParticipants).set({ releasedAt: finishedAt }).where(eq(activityParticipants.activityId, state.id));
  }
  // Um encerramento antes do corte previsto fixa o instante de parada no ponto liquidado.
  const expiryMs = expiresAt === null ? null : expiresAt.getTime() - state.startedAt.getTime();
  const stopMs = finishedAt !== null && toMs !== (state.stopMs ?? expiryMs) ? toMs : state.stopMs;
  const [updated] = await tx.update(activities).set({
    processedMs: toMs, stopMs, checkpoint: batch.checkpoint, revision: state.revision + 1, finishedAt, expiresAt, endReason,
  }).where(eq(activities.id, state.id)).returning();
  if (updated === undefined) throw simulationFailure();
  return updated;
}
