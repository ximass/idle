import { professionLevelForExperience, unlockedRecipeIds } from "@medieval-rpg/game-engine";
import { professionIds } from "@medieval-rpg/game-types";
import { eq, sql } from "drizzle-orm";
import { activeCharacter } from "../characters/active-character.js";
import type { DatabaseTransaction } from "../db/database.service.js";
import { accountRecipes, activityGoldReservations, activitySettlements, characterProfessions, characters } from "../db/schema.js";
import {
  type ActivityClosing, type ActivityRow, type ActivityState, advanceActivityRow, applySettlementAssets, consumeReservedStacks, isStateCurrent,
} from "./activity-settlement.js";
import { type ActivityStack, type ProfessionActivityRunner, type ProfessionBatchResult, simulationFailure } from "./activity-runner.js";

const maxQuantity = 9_223_372_036_854_775_807n;

function sameStacks(first: readonly ActivityStack[], second: readonly ActivityStack[]): boolean {
  const byItem = new Map(second.map(({ itemId, quantity }) => [itemId, quantity]));
  return first.length === second.length && first.every(({ itemId, quantity }) => byItem.get(itemId) === quantity);
}

/**
 * Soma XP profissional ao personagem e registra as receitas que a conta passa a conhecer (D-307). Os níveis vêm da
 * XP gravada antes e depois do lote; só a subida de nível grava receitas, e o conflito ignora as que outro
 * personagem já liberou. A leitura do conhecimento também deriva as receitas do nível alcançado, então a gravação
 * serve de histórico. Devolve as receitas aprendidas agora.
 */
async function grantProfessionExperience(
  tx: DatabaseTransaction, runner: ProfessionActivityRunner, state: ActivityState, characterId: string,
  progress: ProfessionBatchResult["profession"]["progress"], recordedAt: Date,
): Promise<string[]> {
  const [character] = await tx.select({ id: characters.id }).from(characters)
    .where(activeCharacter(state.accountId, characterId)).for("no key update");
  if (character === undefined) throw simulationFailure();

  const learned: string[] = [];
  const { content } = runner;
  for (const { professionId, experience } of progress.toSorted((a, b) => professionIds.indexOf(a.professionId) - professionIds.indexOf(b.professionId))) {
    const [saved] = await tx.insert(characterProfessions).values({ characterId, professionId, experience })
      .onConflictDoUpdate({
        target: [characterProfessions.characterId, characterProfessions.professionId],
        set: { experience: sql`${characterProfessions.experience} + ${experience}`, updatedAt: sql`now()` },
        setWhere: sql`${characterProfessions.experience} <= ${maxQuantity - experience}`,
      }).returning({ experience: characterProfessions.experience });
    if (saved === undefined) throw simulationFailure();
    const level = professionLevelForExperience(saved.experience, content.experienceCurve);
    const levelBefore = professionLevelForExperience(saved.experience - experience, content.experienceCurve);
    const recipeIds = unlockedRecipeIds(content, professionId, levelBefore, level);
    if (recipeIds.length === 0) continue;
    const inserted = await tx.insert(accountRecipes).values(recipeIds.map((recipeId) => ({
      accountId: state.accountId, recipeId, source: "level", characterId, contentVersion: content.version, learnedAt: recordedAt,
    }))).onConflictDoNothing().returning({ recipeId: accountRecipes.recipeId });
    learned.push(...inserted.map(({ recipeId }) => recipeId));
  }
  return learned.toSorted();
}

/**
 * Liquida um lote de coleta ou fabricação sob o lock da conta, na mesma transação: consumo a partir da reserva,
 * produtos, XP individual, receitas da conta, devolução do que sobrou no encerramento, checkpoint e cursor.
 * Devolve `null` quando o estado lido ficou obsoleto. A reserva que o motor informa precisa coincidir com a
 * persistida depois do consumo; senão o lote é recusado sem efeitos (falha técnica, sem recompensa).
 */
export async function settleProfessionBatch(
  tx: DatabaseTransaction, state: ActivityState, runner: ProfessionActivityRunner, toMs: number, batch: ProfessionBatchResult,
  closing: ActivityClosing, recordedAt: Date,
): Promise<ActivityRow | null> {
  if (!(await isStateCurrent(tx, state))) return null;
  const { finishedAt } = closing;
  const [participant] = state.participants;
  if (participant === undefined || state.participants.length !== 1) throw simulationFailure();
  const { profession } = batch;
  if (batch.gold !== 0n) throw simulationFailure();
  const finished = finishedAt !== null;

  const { returned, remaining } = await consumeReservedStacks(tx, state, batch.consumed, finished);
  if (profession.goldConsumed > state.reservedGold) throw simulationFailure();
  const goldLeft = state.reservedGold - profession.goldConsumed;
  if (!sameStacks(remaining, profession.reserved.stacks) || goldLeft !== profession.reserved.gold) throw simulationFailure();
  const goldReturned = finished ? goldLeft : 0n;
  const goldNext = finished ? 0n : goldLeft;
  if (goldNext !== state.reservedGold) {
    await tx.update(activityGoldReservations).set({ remaining: goldNext }).where(eq(activityGoldReservations.activityId, state.id));
  }

  const learnedRecipes = await grantProfessionExperience(tx, runner, state, participant.characterId, profession.progress, recordedAt);

  const decimalStacks = (entries: readonly ActivityStack[]) => entries.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() }));
  const [settlement] = await tx.insert(activitySettlements).values({
    activityId: state.id, fromMs: state.processedMs, toMs, closing: finished, createdAt: recordedAt,
    summary: {
      experience: "0", gold: "0", loot: decimalStacks(batch.loot), equipmentGrants: batch.equipmentGrants,
      consumed: decimalStacks(batch.consumed), returned: decimalStacks(returned),
      profession: {
        kind: profession.kind,
        ...(profession.cycles === undefined ? {} : { cycles: profession.cycles }),
        ...(profession.units === undefined ? {} : { units: profession.units }),
        completed: profession.completed,
        progress: profession.progress.map(({ professionId, experience, levelBefore, level }) => ({
          professionId, experience: experience.toString(), levelBefore, level,
        })),
        goldConsumed: profession.goldConsumed.toString(),
        goldReturned: goldReturned.toString(),
        learnedRecipes,
      },
    },
  }).returning({ id: activitySettlements.id });
  if (settlement === undefined) throw new Error("Falha ao registrar liquidação da atividade.");

  // Produtos e devolução entram juntos; o ouro devolvido é o único crédito de ouro (nenhuma profissão rende ouro).
  const stacks = new Map(batch.loot.map(({ itemId, quantity }) => [itemId, quantity]));
  for (const { itemId, quantity } of returned) stacks.set(itemId, (stacks.get(itemId) ?? 0n) + quantity);
  await applySettlementAssets(tx, state.accountId, settlement.id, {
    gold: goldReturned, stacks, equipmentGrants: batch.equipmentGrants, equipmentDrops: batch.equipmentDrops,
  });
  return advanceActivityRow(tx, state, toMs, batch.checkpoint, closing);
}
