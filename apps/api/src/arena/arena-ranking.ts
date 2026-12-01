import type { ArenaDivisionId, ArenaRanking } from "@medieval-rpg/contracts";
import { arenaRankingPolicy, rankedArenaPolicy } from "@medieval-rpg/game-content";
import { and, asc, count, desc, eq, gt, isNotNull, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { DatabaseService } from "../db/database.service.js";
import { arenaConfigurations, arenaRankedAccounts, characters } from "../db/schema.js";
import { arenaDivisionNumber } from "./arena-ranking-progress.js";

const pageSize = 20;
const { divisions, qualificationChallenges } = arenaRankingPolicy;
const front = alias(characters, "front");
const middle = alias(characters, "middle");
const rear = alias(characters, "rear");

function divisionIdAt(number: number): ArenaDivisionId {
  const division = divisions[number - 1];
  if (division === undefined) throw new RangeError("Divisão de arena inválida.");
  return division.id;
}

export function readArenaRanking(database: DatabaseService, accountId: string, page: number): Promise<ArenaRanking> {
  const accounts = arenaRankedAccounts;
  return database.db.transaction(async (tx) => {
    const [viewer] = await tx.select({
      completedChallenges: accounts.completedChallenges, rating: accounts.rating, highestDivision: accounts.highestDivision,
    }).from(accounts).where(eq(accounts.accountId, accountId));
    const rating = viewer?.rating ?? rankedArenaPolicy.initialRating;
    const highest = viewer?.highestDivision ?? null;
    const [better] = highest === null ? [] : await tx.select({ value: count() }).from(accounts)
      .where(and(isNotNull(accounts.highestDivision), gt(accounts.rating, rating)));
    const position = better === undefined ? null : better.value + 1;

    // A posição é calculada antes da paginação; a chave da conta só estabiliza a ordem de exibição.
    const ranked = tx.$with("ranked").as(tx.select({
      accountId: accounts.accountId, rating: accounts.rating,
      position: sql<number>`(rank() over (order by ${accounts.rating} desc))::integer`.as("position"),
    }).from(accounts).where(isNotNull(accounts.highestDivision)));
    const rows = await tx.with(ranked).select({
      accountId: ranked.accountId, rating: ranked.rating, position: ranked.position,
      front: { classId: front.classId, level: front.level },
      middle: { classId: middle.classId, level: middle.level },
      rear: { classId: rear.classId, level: rear.level },
    }).from(ranked)
      .leftJoin(arenaConfigurations, eq(arenaConfigurations.accountId, ranked.accountId))
      .leftJoin(front, and(eq(front.id, arenaConfigurations.frontCharacterId), isNull(front.deletedAt)))
      .leftJoin(middle, and(eq(middle.id, arenaConfigurations.middleCharacterId), isNull(middle.deletedAt)))
      .leftJoin(rear, and(eq(rear.id, arenaConfigurations.rearCharacterId), isNull(rear.deletedAt)))
      .orderBy(desc(ranked.rating), asc(ranked.accountId)).limit(pageSize + 1).offset((page - 1) * pageSize);

    return {
      page, hasNextPage: rows.length > pageSize, qualificationChallenges, divisions: [...divisions],
      viewer: {
        completedChallenges: viewer?.completedChallenges ?? 0, position, rating,
        divisionId: highest === null ? null : divisionIdAt(arenaDivisionNumber(rating)),
        highestDivisionId: highest === null ? null : divisionIdAt(highest),
      },
      entries: rows.slice(0, pageSize).map((row) => ({
        position: row.position, rating: row.rating, divisionId: divisionIdAt(arenaDivisionNumber(row.rating)),
        isViewer: row.accountId === accountId,
        trio: row.front && row.middle && row.rear ? [row.front, row.middle, row.rear] : [],
      })),
    };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}
