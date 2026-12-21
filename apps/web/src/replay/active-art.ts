/** Identidade visual da ativa, sem dados de dano, duração ou alvo do motor. */
export interface ActiveArt {
  readonly color: number;
  readonly glyph: readonly string[];
  readonly launch: "slash" | "arrow" | "bolt" | "arc" | "seal" | "coil" | "wave";
  readonly resolve: "hit" | "self" | "heal" | "barrier" | "affliction" | "cleanse" | "target";
  readonly duration: number;
  readonly status?: "burn" | "poison" | "freeze";
  readonly shots?: 1 | 2;
}
