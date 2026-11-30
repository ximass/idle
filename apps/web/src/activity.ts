import type { Activity, ActivityEndReason, CombatPosition, TrioFormation } from "@medieval-rpg/contracts";

export const activityEndLabels: Readonly<Record<ActivityEndReason, string>> = {
  death: "Personagem derrotado",
  supplies: "Acabaram as poções reservadas",
  "offline-limit": "Limite de 12 horas offline atingido",
  stopped: "Expedição interrompida",
  "time-limit": "Limite de 12 horas atingido",
  "defeat-limit": "Trio derrotado três vezes seguidas",
};

export const positionLabels: Readonly<Record<CombatPosition, string>> = {
  front: "Linha frontal", middle: "Linha intermediária", rear: "Retaguarda",
};

export function savedFormation(party: Activity["party"]): TrioFormation | undefined {
  const front = party?.find(({ position }) => position === "front")?.characterId;
  const middle = party?.find(({ position }) => position === "middle")?.characterId;
  const rear = party?.find(({ position }) => position === "rear")?.characterId;
  if (front && middle && rear) return { front, middle, rear };
}
