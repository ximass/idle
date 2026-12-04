import type { Activity, ActivityEndReason, CombatPosition, ProfessionActivityInfo, TrioFormation } from "@medieval-rpg/contracts";
import { isDungeon, locationName } from "./content/labels";
import { nodeName, recipeName } from "./content/professions";

export const activityEndLabels: Readonly<Record<ActivityEndReason, string>> = {
  death: "Personagem derrotado",
  supplies: "Acabaram as poções reservadas",
  "offline-limit": "Limite de 12 horas offline atingido",
  stopped: "Atividade interrompida",
  "time-limit": "Limite de 12 horas atingido",
  "defeat-limit": "Trio derrotado três vezes seguidas",
  completed: "Fila de fabricação concluída",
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

export const battlefieldHash = "#campo-de-batalha";

export function dungeonRoute(activityId: string, hash = "") {
  return { name: "dungeon", params: { activityId }, hash };
}

export type ActivityCategory = "expedition" | "dungeon" | "gathering" | "crafting";

/** Atividade de coleta ou fabricação; as de combate usam cena e replay, estas não. */
export function isProfessionActivity(activity: Activity | null | undefined): boolean {
  return activity?.profession !== undefined || activity?.kind === "gathering" || activity?.kind === "crafting";
}

/**
 * Atividade de combate em andamento (expedição ou dungeon). Só essas são encerradas por mudança de equipamento,
 * atributos ou habilidades PvE; coleta e fabricação seguem abertas (D-309).
 */
export function isCombatActivity(activity: Activity | null | undefined): boolean {
  return activity !== null && activity !== undefined && activity.finishedAt === null && !isProfessionActivity(activity);
}

export function activityCategory(activity: Activity): ActivityCategory {
  if (activity.profession !== undefined) return activity.profession.kind;
  if (activity.kind === "gathering" || activity.kind === "crafting") return activity.kind;
  return activity.kind === "dungeon" || isDungeon(activity.locationId) ? "dungeon" : "expedition";
}

const runningLabels: Readonly<Record<ActivityCategory, string>> = {
  expedition: "Em expedição", dungeon: "Na dungeon", gathering: "Coletando", crafting: "Fabricando",
};

const nouns: Readonly<Record<ActivityCategory, string>> = {
  expedition: "expedição", dungeon: "dungeon", gathering: "coleta", crafting: "fabricação",
};

/** "expedição", "dungeon", "coleta" ou "fabricação". */
export function activityNoun(activity: Activity): string {
  return nouns[activityCategory(activity)];
}

/** Estado de uma atividade aberta: "Em expedição", "Coletando", "Encerrando atividade"... */
export function runningLabel(activity: Activity): string {
  return activity.stopMs === null ? runningLabels[activityCategory(activity)] : "Encerrando atividade";
}

/**
 * Encerramento agendado de uma atividade aberta, em ms desde a época: `startedAt` + `stopMs`. A coleta nunca interrompe
 * um ciclo iniciado, então a parada fica agendada para o fim do ciclo e a atividade segue aberta, "encerrando", até lá.
 * Nulo sem parada pedida ou com a atividade já encerrada.
 */
export function scheduledStopAt(activity: Activity | null | undefined): number | null {
  if (activity === null || activity === undefined || activity.finishedAt !== null || activity.stopMs === null) return null;
  return Date.parse(activity.startedAt) + activity.stopMs;
}

/**
 * Estimativa do fim do ciclo de coleta em andamento em `atMs`: a primeira fronteira de ciclo igual ou posterior, limitada
 * ao prazo. Serve só para avisar antes do pedido; o servidor decide o instante e a atividade o informa em `stopMs`.
 */
export function gatheringCycleEndsAt(activity: Activity, atMs: number): number | null {
  const { profession } = activity;
  if (profession?.kind !== "gathering") return null;
  const startedAt = Date.parse(activity.startedAt);
  const limitMs = activity.expiresAt === null ? Number.POSITIVE_INFINITY : Date.parse(activity.expiresAt) - startedAt;
  const elapsedMs = Math.max(activity.processedMs, atMs - startedAt);
  return startedAt + Math.min(Math.ceil(elapsedMs / profession.cycleMs) * profession.cycleMs, limitMs);
}

/** "1 unidade" ou "12 unidades". */
export function unitsLabel(units: number): string {
  return units === 1 ? "1 unidade" : `${units.toLocaleString("pt-BR")} unidades`;
}

/** Resumo da fila: a receita, quando há uma só, ou o total de receitas e unidades. */
export function queueSummary(queue: ProfessionActivityInfo & { kind: "crafting" }): string {
  const [first] = queue.queue;
  if (queue.queue.length === 1 && first !== undefined) return `${recipeName(first.recipeId)}, ${unitsLabel(first.quantity)}`;
  return `${queue.queue.length} receitas, ${unitsLabel(queue.units)}`;
}

/** Onde a atividade acontece: localidade, nó de coleta ou fila de fabricação. */
export function activityPlace(activity: Activity): string {
  const { profession } = activity;
  if (profession?.kind === "gathering") return nodeName(profession.nodeId);
  if (profession?.kind === "crafting") return queueSummary(profession);
  return locationName(activity.locationId);
}

/**
 * Tela de gestão da atividade do personagem: profissões para coleta e fabricação, a tela própria da dungeon pelo ID da
 * atividade e expedições nos demais casos.
 */
export function activityRoute(activity: Activity | null | undefined, characterId: string) {
  if (isProfessionActivity(activity)) return { name: "professions", query: { personagem: characterId } } as const;
  if (activity && activityCategory(activity) === "dungeon") return dungeonRoute(activity.id);
  return { name: "expedition", params: { id: characterId } } as const;
}
