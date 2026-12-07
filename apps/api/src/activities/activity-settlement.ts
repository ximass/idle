import type { EquipmentRarity } from "@medieval-rpg/game-types";
import { BadRequestException, ConflictException } from "@nestjs/common";
import { and, eq, isNull, sql } from "drizzle-orm";
import { activeCharacter } from "../characters/active-character.js";
import type { DatabaseTransaction } from "../db/database.service.js";
import {
  activities, activityGoldReservations, activityParticipants, activitySettlements, characterResources, characters, inventoryReservations,
} from "../db/schema.js";
import { applyAssetChanges } from "../economy/asset-changes.js";
import { type ActivityStack, type CombatBatchResult, simulationFailure } from "./activity-runner.js";

export type ActivityRow = typeof activities.$inferSelect;
type Participant = Pick<typeof activityParticipants.$inferSelect, "characterId" | "position" | "equipmentAppearance">;
/** `reserved` são os empilháveis reservados e `reservedGold` o ouro ainda comprometido (fabricação, D-305). */
export type ActivityState = ActivityRow & { participants: Participant[]; reserved: ActivityStack[]; reservedGold: bigint };
export type ActivityClosing = Pick<ActivityRow, "finishedAt" | "expiresAt" | "endReason">;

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

/** Ouro ainda comprometido pela atividade; zero quando não há reserva. */
export async function readGoldReservation(tx: Pick<DatabaseTransaction, "select">, id: string): Promise<bigint> {
  const [reservation] = await tx.select({ remaining: activityGoldReservations.remaining })
    .from(activityGoldReservations).where(eq(activityGoldReservations.activityId, id));
  return reservation?.remaining ?? 0n;
}

/**
 * Confere sob o lock da conta que a atividade segue aberta na revisão e no cursor lidos, com os mesmos
 * participantes ativos e as mesmas reservas. Falso quando o estado lido ficou obsoleto.
 */
export async function isStateCurrent(tx: DatabaseTransaction, state: ActivityState): Promise<boolean> {
  const current = await tx.select({
    revision: activities.revision, processedMs: activities.processedMs, characterId: activityParticipants.characterId,
  }).from(activities).innerJoin(activityParticipants, eq(activities.id, activityParticipants.activityId))
    .where(and(eq(activities.id, state.id), eq(activities.accountId, state.accountId),
      isNull(activities.finishedAt), isNull(activityParticipants.releasedAt)));
  if (current.length !== state.participants.length || state.participants.some(({ characterId }) => !current.some((entry) =>
    entry.characterId === characterId && entry.revision === state.revision && entry.processedMs === state.processedMs))) return false;

  const reserved = await readReservations(tx, state.id);
  if (reserved.length !== state.reserved.length || reserved.some((entry, index) => {
    const previous = state.reserved[index];
    return entry.itemId !== previous?.itemId || entry.quantity !== previous.quantity;
  })) return false;
  return (await readGoldReservation(tx, state.id)) === state.reservedGold;
}

/**
 * Desconta `consumed` das reservas de empilháveis. Com a atividade encerrada, o que sobra volta à conta (devolvido) e
 * a reserva zera. Devolve `remaining`, o que restava reservado depois do consumo do lote (também no encerramento,
 * antes de zerar), e `returned`, o que deve voltar ao estoque.
 */
export async function consumeReservedStacks(
  tx: DatabaseTransaction, state: ActivityState, consumedStacks: readonly ActivityStack[], finished: boolean,
): Promise<{ returned: ActivityStack[]; remaining: ActivityStack[] }> {
  const consumed = new Map(consumedStacks.map(({ itemId, quantity }) => [itemId, quantity]));
  const returned: ActivityStack[] = [];
  const remainingAfter: ActivityStack[] = [];
  for (const { itemId, quantity } of state.reserved) {
    const remaining = quantity - (consumed.get(itemId) ?? 0n);
    if (remaining < 0n) throw simulationFailure();
    consumed.delete(itemId);
    if (remaining > 0n) remainingAfter.push({ itemId, quantity: remaining });
    if (finished && remaining > 0n) returned.push({ itemId, quantity: remaining });
    const next = finished ? 0n : remaining;
    if (next !== quantity) {
      await tx.update(inventoryReservations).set({ remaining: next }).where(and(
        eq(inventoryReservations.activityId, state.id), eq(inventoryReservations.itemId, itemId),
      ));
    }
  }
  if (consumed.size > 0) throw simulationFailure();
  return { returned, remaining: remainingAfter };
}

/** Libera os participantes e grava cursor, checkpoint e revisão; devolve a atividade atualizada. */
export async function advanceActivityRow(
  tx: DatabaseTransaction, state: ActivityState, toMs: number, checkpoint: unknown,
  { finishedAt, expiresAt, endReason }: ActivityClosing,
): Promise<ActivityRow> {
  if (finishedAt !== null) {
    await tx.update(activityParticipants).set({ releasedAt: finishedAt }).where(eq(activityParticipants.activityId, state.id));
  }
  // Um encerramento antes do corte previsto fixa o instante de parada no ponto liquidado.
  const expiryMs = expiresAt === null ? null : expiresAt.getTime() - state.startedAt.getTime();
  const stopMs = finishedAt !== null && toMs !== (state.stopMs ?? expiryMs) ? toMs : state.stopMs;
  const [updated] = await tx.update(activities).set({
    processedMs: toMs, stopMs, checkpoint, revision: state.revision + 1, finishedAt, expiresAt, endReason,
  }).where(eq(activities.id, state.id)).returning();
  if (updated === undefined) throw simulationFailure();
  return updated;
}

/** Credita à conta o resultado do lote em uma única operação econômica identificada pela liquidação. */
export async function applySettlementAssets(
  tx: DatabaseTransaction, accountId: string, settlementId: string,
  assets: {
    gold: bigint; stacks: ReadonlyMap<string, bigint>; equipmentGrants: readonly string[];
    equipmentDrops: readonly { definitionId: string; rarity: EquipmentRarity }[] | undefined;
  },
): Promise<void> {
  const drops = assets.equipmentDrops ?? assets.equipmentGrants.map((definitionId) => ({ definitionId, rarity: "common" as const }));
  if (drops.length !== assets.equipmentGrants.length
    || drops.some(({ definitionId }, index) => definitionId !== assets.equipmentGrants[index])) throw simulationFailure();
  if (assets.gold === 0n && assets.stacks.size === 0 && drops.length === 0) return;
  try {
    await applyAssetChanges(tx, accountId, {
      operationKey: settlementId, reason: "activity-settlement", gold: assets.gold,
      stacks: Array.from(assets.stacks, ([itemId, quantity]) => ({ itemId, quantity })), equipmentGrants: [...drops],
    });
  } catch (error) {
    if (error instanceof BadRequestException || error instanceof ConflictException) throw simulationFailure();
    throw error;
  }
}

/**
 * `recordedAt` vem do relógio do serviço e deve ser lido com o lock da conta já adquirido e mantido até
 * o commit: o relatório offline depende disso para não pular liquidações. Devolve `null` quando o estado
 * lido ficou obsoleto; senão, a atividade atualizada.
 */
export async function settleBatch(
  tx: DatabaseTransaction, state: ActivityState, toMs: number, batch: CombatBatchResult,
  closing: ActivityClosing, recordedAt: Date,
): Promise<ActivityRow | null> {
  if (!(await isStateCurrent(tx, state))) return null;
  const { finishedAt } = closing;

  const [leader] = state.participants;
  if (leader === undefined) throw simulationFailure();
  const members = "members" in batch ? batch.members : [{ ...batch, characterId: leader.characterId }];
  if (members.length !== state.participants.length || state.participants.some(({ characterId }) =>
    members.filter((member) => member.characterId === characterId).length !== 1)) throw simulationFailure();

  const { returned } = await consumeReservedStacks(tx, state, batch.consumed, finishedAt !== null);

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
      ...("dungeonRuns" in batch && batch.dungeonRuns !== undefined ? { dungeonRuns: batch.dungeonRuns } : {}),
      ...("dungeonHighestStage" in batch && batch.dungeonHighestStage !== undefined ? { dungeonHighestStage: batch.dungeonHighestStage } : {}),
      ...(batch.lastEncounter ? { replay: batch.lastEncounter } : {}),
    },
  }).returning({ id: activitySettlements.id });
  if (settlement === undefined) throw new Error("Falha ao registrar liquidação da atividade.");

  const stacks = new Map(batch.loot.map(({ itemId, quantity }) => [itemId, quantity]));
  for (const { itemId, quantity } of returned) stacks.set(itemId, (stacks.get(itemId) ?? 0n) + quantity);
  await applySettlementAssets(tx, state.accountId, settlement.id, {
    gold: batch.gold, stacks, equipmentGrants: batch.equipmentGrants, equipmentDrops: batch.equipmentDrops,
  });
  return advanceActivityRow(tx, state, toMs, batch.checkpoint, closing);
}
