import {
  type CraftingRecipeDefinition,
  type GatheringNodeDefinition,
  type ProfessionActivityPhase,
  type ProfessionAdvance,
  type ProfessionContent,
  type ProfessionStack,
  professionIds,
} from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";
import { IncompatibleVersionsError } from "./validate-combat-data.js";
import { maxProfessionQuantity } from "./validate-profession-content.js";

export function plainObject(value: unknown, field: string): Record<string, unknown> {
  requireValue(typeof value === "object" && value !== null && !Array.isArray(value), field, "esperado objeto");
  return value as Record<string, unknown>;
}

export function readIdentifier(value: unknown, field: string): string {
  requireValue(typeof value === "string" && value.length >= 1 && value.length <= 128, field, "texto inválido");
  return value;
}

export function readSeed(value: unknown): string {
  requireValue(typeof value === "string" && value.length >= 1 && value.length <= 200, "seed", "esperado texto com 1 a 200 unidades");
  return value;
}

/** Lê XP persistida como string decimal canônica. */
export function readExperience(value: unknown, field: string): bigint {
  requireValue(typeof value === "string" && /^(0|[1-9][0-9]{0,18})$/.test(value), field, "esperada string decimal canônica");
  const experience = BigInt(value);
  requireValue(experience <= maxProfessionQuantity, field, "fora do limite");
  return experience;
}

export function addExperience(current: bigint, gained: bigint, field: string): bigint {
  const total = current + gained;
  requireValue(total <= maxProfessionQuantity, field, "limite de XP excedido");
  return total;
}

export function readProfessionId(value: unknown, field: string) {
  const id = professionIds.find((candidate) => candidate === value);
  requireValue(id !== undefined, field, "profissão desconhecida");
  return id;
}

export function readPhase(value: unknown, processedMs: number): ProfessionActivityPhase {
  const record = plainObject(value, "phase");
  if (record.kind === "running") return { kind: "running" };
  requireValue(record.kind === "ended", "phase.kind", "fase desconhecida");
  const reason = record.reason;
  requireValue(reason === "completed" || reason === "deadline" || reason === "closed", "phase.reason", "motivo desconhecido");
  const atMs = integer(record.atMs, "phase.atMs");
  requireValue(atMs === processedMs, "phase.atMs", "encerramento incompatível com o cursor");
  return { kind: "ended", atMs, reason };
}

export function checkVersions(record: Record<string, unknown>, content: ProfessionContent, schemaVersion: number, kind: string): void {
  if (record.schemaVersion !== schemaVersion) {
    throw new IncompatibleVersionsError("checkpoint.schemaVersion: versão incompatível");
  }
  if (record.activityVersion !== content.version) {
    throw new IncompatibleVersionsError("checkpoint.activityVersion: versão incompatível");
  }
  requireValue(record.kind === kind, "checkpoint.kind", "tipo de atividade incompatível");
}

export function findNode(content: ProfessionContent, nodeId: string): GatheringNodeDefinition {
  const node = content.gatheringNodes.find(({ id }) => id === nodeId);
  requireValue(node !== undefined, "nodeId", "nó de coleta inexistente");
  return node;
}

export function findRecipe(content: ProfessionContent, recipeId: string, field = "recipeId"): CraftingRecipeDefinition {
  const recipe = content.recipes.find(({ id }) => id === recipeId);
  requireValue(recipe !== undefined, field, "receita inexistente");
  return recipe;
}

/**
 * Valida o corte e o limita ao prazo da atividade. Um evento em `t` ocorre quando `t < untilMs`. O evento no próprio
 * corte (`t === untilMs`) também ocorre quando o corte é o prazo, para que uma fila de exatamente 12 h se conclua por
 * inteiro, ou quando o lote encerra a atividade (`closing`): o ciclo ou a unidade que termina no instante do
 * encerramento já foi concluído e conta. Nos lotes intermediários o corte é exclusivo, e o evento no corte pertence
 * ao lote seguinte, o que mantém a execução contínua e a segmentada equivalentes.
 */
export function resolveCut(processedMs: number, input: ProfessionAdvance, limitMs: number) {
  requireValue(typeof input.closing === "boolean", "closing", "esperado booleano");
  integer(input.untilMs, "untilMs", processedMs);
  requireValue(input.closing || input.untilMs > processedMs, "untilMs", "intervalo vazio sem encerramento");
  const cutMs = Math.min(input.untilMs, limitMs);
  const reachesDeadline = cutMs === limitMs;
  const includesCut = reachesDeadline || input.closing;
  return {
    cutMs,
    reachesDeadline,
    occurs: (atMs: number) => atMs < cutMs || (atMs === cutMs && includesCut),
  };
}

/** Soma quantidades por item e devolve a lista ordenada por ID. */
export class StackTotals {
  private readonly totals = new Map<string, bigint>();

  add(itemId: string, quantity: bigint): void {
    this.totals.set(itemId, (this.totals.get(itemId) ?? 0n) + quantity);
  }

  toList(): ProfessionStack[] {
    return Array.from(this.totals, ([itemId, quantity]) => ({ itemId, quantity })).toSorted((a, b) =>
      a.itemId < b.itemId ? -1 : a.itemId > b.itemId ? 1 : 0,
    );
  }
}
