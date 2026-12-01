import { arenaRankingPolicy } from "@medieval-rpg/game-content";
import { expect, test } from "vitest";
import { advanceArenaRanking, arenaDivisionNumber } from "../src/arena/arena-ranking-progress.js";

test("cada divisão começa no limiar aprovado e Bronze abrange o Elo inicial", () => {
  for (const [index, { minimumRating }] of arenaRankingPolicy.divisions.entries()) {
    expect(arenaDivisionNumber(minimumRating)).toBe(index + 1);
    if (index > 0) expect(arenaDivisionNumber(minimumRating - 1)).toBe(index);
  }
});

test("a quinta ofensiva abre o ranking e o maior título pode ser obtido na defesa", () => {
  const pending = { completedChallenges: 4, highestDivision: null };
  expect(advanceArenaRanking(pending, 2_050, "defense")).toEqual(pending);
  const qualified = advanceArenaRanking(pending, 1_500, "offense");
  expect(qualified).toEqual({ completedChallenges: 5, highestDivision: 1 });
  const promoted = advanceArenaRanking(qualified, 1_950, "defense");
  expect(promoted).toEqual({ completedChallenges: 5, highestDivision: 6 });
  expect(advanceArenaRanking(promoted, 1_499, "offense")).toEqual({ completedChallenges: 6, highestDivision: 6 });
});
