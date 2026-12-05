import { professionLevelForExperience } from "@medieval-rpg/game-engine";
import {
  type ProfessionExperienceCurve, type ProfessionId, type QuestFacts, professionIds,
} from "@medieval-rpg/game-types";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import type { DatabaseTransaction } from "../db/database.service.js";
import {
  arenaTrainingMatches, characterProfessions, characters, economyOperations, marketListings,
} from "../db/schema.js";

export interface QuestFactSources {
  /** Localidade de um `activities.runner_id` (registro de executores da API); ausente para executor desconhecido. */
  readonly runnerLocation: (runnerId: string) => string | undefined;
  readonly professionExperienceCurve: ProfessionExperienceCurve;
}

/** Soma segura: o PostgreSQL devolve `bigint` como texto; contagens acima da faixa segura do JavaScript são recusadas. */
function safeCount(value: unknown, field: string): number {
  const parsed = typeof value === "number" ? value : Number(value ?? 0);
  if (!Number.isSafeInteger(parsed) || parsed < 0) throw new Error(`Fato de missão fora da faixa segura: ${field}.`);
  return parsed;
}

function add(record: Record<string, number>, key: string, amount: number): void {
  record[key] = (record[key] ?? 0) + amount;
}

/**
 * Fatos da conta para `evaluateQuests`, derivados só do estado já liquidado e confirmado (nenhum valor vem do cliente).
 * Cada consulta lê a origem documentada em `QuestObjective`. O chamador escolhe o contexto: leitura `repeatable read`
 * em `GET /quests`, ou a transação da reivindicação, que já mantém o lock econômico da conta.
 */
export async function readQuestFacts(tx: DatabaseTransaction, accountId: string, sources: QuestFactSources): Promise<QuestFacts> {
  const active = and(eq(characters.accountId, accountId), isNull(characters.deletedAt));

  // Personagens ativos: contagem, maior nível e maior soma de pontos alocados.
  const [characterRow] = await tx.select({
    count: sql<string>`count(*)`,
    level: sql<string>`coalesce(max(${characters.level}), 0)`,
    allocated: sql<string>`coalesce(max(${characters.strength} + ${characters.intelligence} + ${characters.vitality}
      + ${characters.agility} + ${characters.spirit}), 0)`,
  }).from(characters).where(active);

  // Maior contagem de habilidades aprendidas entre os personagens ativos.
  const skills = await tx.execute<{ most: string }>(sql`
    select coalesce(max(learned.total), 0)::text as most from (
      select count(*) as total from game.character_skills k join game.characters c on c.id = k.character_id
      where c.account_id = ${accountId} and c.deleted_at is null group by k.character_id) learned`);

  // Vitórias por executor (jsonb `summary.totals.victories`), depois agrupadas por localidade pelo registro da API.
  const victories = await tx.execute<{ runner_id: string; victories: string }>(sql`
    select a.runner_id, coalesce(sum((s.summary #>> '{totals,victories}')::bigint), 0)::text as victories
    from game.activity_settlements s join game.activities a on a.id = s.activity_id
    where a.account_id = ${accountId} and s.summary #>> '{totals,victories}' is not null
    group by a.runner_id`);
  const locationVictories: Record<string, number> = {};
  for (const { runner_id, victories: total } of victories.rows) {
    const locationId = sources.runnerLocation(runner_id);
    if (locationId !== undefined) add(locationVictories, locationId, safeCount(total, `locationVictories.${locationId}`));
  }

  // Runs concluídas de dungeon (jsonb `summary.clears`).
  const clears = await tx.execute<{ clears: string }>(sql`
    select coalesce(sum((s.summary ->> 'clears')::bigint), 0)::text as clears
    from game.activity_settlements s join game.activities a on a.id = s.activity_id
    where a.account_id = ${accountId} and s.summary ->> 'clears' is not null`);

  // Unidades fabricadas por receita (jsonb `summary.profession.completed[]`).
  const crafted = await tx.execute<{ recipe_id: string; units: string }>(sql`
    select e ->> 'recipeId' as recipe_id, sum((e ->> 'units')::bigint)::text as units
    from game.activity_settlements s join game.activities a on a.id = s.activity_id
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(s.summary #> '{profession,completed}') = 'array' then s.summary #> '{profession,completed}' else '[]'::jsonb end
    ) as e
    where a.account_id = ${accountId}
    group by e ->> 'recipeId'`);
  const craftedUnits: Record<string, number> = {};
  for (const { recipe_id, units } of crafted.rows) add(craftedUnits, recipe_id, safeCount(units, `craftedUnits.${recipe_id}`));

  const [training] = await tx.select({ total: sql<string>`count(*)` }).from(arenaTrainingMatches)
    .where(eq(arenaTrainingMatches.accountId, accountId));

  // Maior experiência de cada profissão entre os personagens ativos, convertida em nível pela curva do conteúdo.
  const experience = await tx.select({
    professionId: characterProfessions.professionId, experience: sql<string>`max(${characterProfessions.experience})`,
  }).from(characterProfessions).innerJoin(characters, eq(characters.id, characterProfessions.characterId)).where(active)
    .groupBy(characterProfessions.professionId);
  const professionLevels: Partial<Record<ProfessionId, number>> = {};
  for (const { professionId, experience: total } of experience) {
    if (!professionIds.some((id) => id === professionId)) continue;
    professionLevels[professionId] = professionLevelForExperience(BigInt(total), sources.professionExperienceCurve);
  }

  const trades = await tx.select({ kind: economyOperations.kind, total: sql<string>`count(*)` }).from(economyOperations)
    .where(and(eq(economyOperations.accountId, accountId), inArray(economyOperations.kind, ["npc-buy", "npc-sell"])))
    .groupBy(economyOperations.kind);
  const tradeCount = (kind: "npc-buy" | "npc-sell") => safeCount(trades.find((row) => row.kind === kind)?.total, kind);

  const [listings] = await tx.select({ total: sql<string>`count(*)` }).from(marketListings)
    .where(eq(marketListings.sellerAccountId, accountId));

  return {
    characterCount: safeCount(characterRow?.count, "characterCount"),
    highestCharacterLevel: safeCount(characterRow?.level, "highestCharacterLevel"),
    highestAllocatedAttributePoints: safeCount(characterRow?.allocated, "highestAllocatedAttributePoints"),
    highestLearnedSkillCount: safeCount(skills.rows[0]?.most, "highestLearnedSkillCount"),
    locationVictories,
    dungeonClears: safeCount(clears.rows[0]?.clears, "dungeonClears"),
    arenaTrainingMatches: safeCount(training?.total, "arenaTrainingMatches"),
    professionLevels,
    craftedUnits,
    merchantPurchases: tradeCount("npc-buy"),
    merchantSales: tradeCount("npc-sell"),
    marketListings: safeCount(listings?.total, "marketListings"),
  };
}
