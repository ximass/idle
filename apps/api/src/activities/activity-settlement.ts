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
type Participant = Pick<typeof activityParticipants.$inferSelect, "characterId" | "position" | "equipmentAppearance">;
export type ActivityState = ActivityRow & { participants: Participant[]; reserved: ActivityStack[] };

export function readParticipants(tx: Pick<DatabaseTransaction, "select">, id: string) {
  return tx.select({
    characterId: activityParticipants.characterId,
    position: activityParticipants.position,
    equipmentAppearance: activityParticipants.equipmentAppearance,
  }).from(activityParticipants).where(eq(activityParticipants.activityId, id))
    .orderBy(sql`case ${activityParticipants.position} when 'front' then 0 when 'middle' then 1 else 2 end`);
}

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
  const current = await tx.select({
    revision: activities.revision, processedMs: activities.processedMs, characterId: activityParticipants.characterId,
  }).from(activities).innerJoin(activityParticipants, eq(activities.id, activityParticipants.activityId))
    .where(and(eq(activities.id, state.id), eq(activities.accountId, state.accountId),
      isNull(activities.finishedAt), isNull(activityParticipants.releasedAt)));
  if (current.length !== state.participants.length || state.participants.some(({ characterId }) => !current.some((entry) =>
    entry.characterId === characterId && entry.revision === state.revision && entry.processedMs === state.processedMs))) return null;

  const [leader] = state.participants;
  if (leader === undefined) throw simulationFailure();
  const members = "members" in batch ? batch.members : [{ ...batch, characterId: leader.characterId }];
  if (members.length !== state.participants.length || state.participants.some(({ characterId }) =>
    members.filter((member) => member.characterId === characterId).length !== 1)) throw simulationFailure();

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
  for (const { characterId, experience, resources, level } of members.toSorted((a, b) => a.characterId.localeCompare(b.characterId))) {
    const [character] = await tx.update(characters).set({
      experience: sql`${characters.experience} + ${experience}`,
      ...(level === undefined ? {} : { level: sql`greatest(${characters.level}, ${level})` }),
      updatedAt: sql`now()`,
    }).where(and(activeCharacter(state.accountId, characterId),
      sql`${characters.experience} <= ${9_223_372_036_854_775_807n - experience}`,
    )).returning({ id: characters.id });
    if (character === undefined) throw simulationFailure();
    await tx.insert(characterResources).values({ characterId, ...resources })
      .onConflictDoUpdate({ target: characterResources.characterId, set: resources });
  }

  const decimalStacks = (entries: ActivityStack[]) => entries.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() }));
  const [settlement] = await tx.insert(activitySettlements).values({
    activityId: state.id, fromMs: state.processedMs, toMs, closing: finishedAt !== null, createdAt: recordedAt,
    summary: {
      experience: "experience" in batch ? batch.experience.toString() : "0", gold: batch.gold.toString(), loot: decimalStacks(batch.loot),
      equipmentGrants: batch.equipmentGrants, consumed: decimalStacks(batch.consumed), returned: decimalStacks(returned),
      ...("members" in batch
        ? { members: batch.members.map(({ characterId, experience, level }) => ({ characterId, experience: experience.toString(), level })) }
        : batch.level === undefined ? {} : { level: batch.level }),
      ...(batch.totals === undefined ? {} : { totals: batch.totals }),
      ...("clears" in batch && batch.clears !== undefined ? { clears: batch.clears } : {}),
      ...(batch.lastEncounter ? { replay: batch.lastEncounter } : {}),
    },
  }).returning({ id: activitySettlements.id });
  if (settlement === undefined) throw new Error("Falha ao registrar liquidação da atividade.");

  const stacks = new Map(batch.loot.map(({ itemId, quantity }) => [itemId, quantity]));
  for (const { itemId, quantity } of returned) stacks.set(itemId, (stacks.get(itemId) ?? 0n) + quantity);
  const drops = batch.equipmentDrops ?? batch.equipmentGrants.map((definitionId) => ({ definitionId, rarity: "common" as const }));
  if (drops.length !== batch.equipmentGrants.length
    || drops.some(({ definitionId }, index) => definitionId !== batch.equipmentGrants[index])) throw simulationFailure();
  if (batch.gold > 0n || stacks.size > 0 || drops.length > 0) {
    try {
      await applyAssetChanges(tx, state.accountId, {
        operationKey: settlement.id, reason: "activity-settlement", gold: batch.gold,
        stacks: Array.from(stacks, ([itemId, quantity]) => ({ itemId, quantity })), equipmentGrants: drops,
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
