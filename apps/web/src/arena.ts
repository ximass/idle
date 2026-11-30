import type { TrainingMatch } from "@medieval-rpg/contracts";

export const trainingOutcomeLabels: Readonly<Record<TrainingMatch["outcome"], string>> = {
  victory: "Vitória",
  defeat: "Derrota",
  draw: "Empate",
};
