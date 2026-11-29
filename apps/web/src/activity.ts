import type { ActivityEndReason } from "@medieval-rpg/contracts";

export const activityEndLabels: Readonly<Record<ActivityEndReason, string>> = {
  death: "Personagem derrotado",
  supplies: "Acabaram as poções reservadas",
  "offline-limit": "Limite de 12 horas offline atingido",
  stopped: "Expedição interrompida",
};
