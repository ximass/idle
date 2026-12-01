import { freezeFixture } from "./experimental.js";
import { rankedArenaPolicy } from "./mvp-ranked-arena.js";

const initialRating = rankedArenaPolicy.initialRating;

export const arenaRankingPolicy = freezeFixture({
  qualificationChallenges: 5,
  // A posição no catálogo é o número da divisão salvo no progresso (Bronze = 1).
  divisions: [
    { id: "bronze", name: "Bronze", minimumRating: 0, title: "Bronze da Arena" },
    { id: "silver", name: "Prata", minimumRating: initialRating + 50, title: "Prata da Arena" },
    { id: "gold", name: "Ouro", minimumRating: initialRating + 150, title: "Ouro da Arena" },
    { id: "platinum", name: "Platina", minimumRating: initialRating + 250, title: "Platina da Arena" },
    { id: "diamond", name: "Diamante", minimumRating: initialRating + 350, title: "Diamante da Arena" },
    { id: "master", name: "Mestre", minimumRating: initialRating + 450, title: "Mestre da Arena" },
    { id: "legendary", name: "Lendário", minimumRating: initialRating + 550, title: "Lendário da Arena" },
  ] as const,
});
