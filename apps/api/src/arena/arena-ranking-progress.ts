import { arenaRankingPolicy } from "@medieval-rpg/game-content";

export function arenaDivisionNumber(rating: number): number {
  return arenaRankingPolicy.divisions.findLastIndex(({ minimumRating }) => rating >= minimumRating) + 1;
}

interface ArenaRankingProgress {
  readonly completedChallenges: number;
  readonly highestDivision: number | null;
}

/** Chamado apenas na liquidação bem-sucedida, sob os mesmos locks e transação do Elo. */
export function advanceArenaRanking(
  progress: ArenaRankingProgress, rating: number, side: "offense" | "defense",
): ArenaRankingProgress {
  const completedChallenges = progress.completedChallenges + Number(side === "offense");
  const highestDivision = completedChallenges >= arenaRankingPolicy.qualificationChallenges
    ? Math.max(progress.highestDivision ?? 0, arenaDivisionNumber(rating))
    : null;
  return { completedChallenges, highestDivision };
}
