import type { CombatOutcome, CombatSide } from "@medieval-rpg/game-types";

interface SideSurvival {
  readonly side: CombatSide;
  readonly hasSurvivors: boolean;
}

/** Avalia a eliminação após aplicar todos os lotes do mesmo instante. */
export function resolveElimination(
  first: SideSurvival,
  second: SideSurvival,
): CombatOutcome | undefined {
  if (first.hasSurvivors && second.hasSurvivors) return undefined;
  if (!first.hasSurvivors && !second.hasSurvivors) return { kind: "draw" };
  return {
    kind: "victory",
    winner: first.hasSurvivors ? first.side : second.side,
  };
}
