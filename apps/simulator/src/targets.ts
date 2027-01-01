import {
  autoPotionDungeonRules, autoPotionExpeditionRules, rebalancedDungeonRules, calibratedLocations, rebalancedWaveRules,
  classGearContent, classGearRules, currentContent, eldoriaLocations, fangDen, fangDenClassGear, fangDenRooms, greenFields, greenFieldsGear,
  hollowOakClearing, type InventoryCatalog, mvpAlphaActivityRules, mvpAlphaContent, mvpAlphaRules, mvpDungeonActivityRules,
  mvpDungeonContent, mvpDungeonRules, rebalancedContent, rebalancedExpeditionRules, type PacedLocationId, pacedLocationIds, rebalancedRules,
  unifiedContent, unifiedDungeonRules, unifiedExpeditionRules, unifiedRules, unifiedWaveCombatRules, unifiedWaveRules,
  rebalancedWaveCombatRules, type WavePace, worldContent, worldRules,
} from "@medieval-rpg/game-content";
import type { PveActivityDefinition } from "@medieval-rpg/game-engine";

/**
 * Alvo de simulação: um conjunto nomeado de atividades PvE (localidades solo e dungeons), cada uma com as
 * regras da atividade, as regras de combate e o conteúdo com que o motor as executa. Nova região ou nova
 * versão de conteúdo entra como uma entrada em `simulationTargets`; nenhuma lógica de simulação muda.
 */
export interface SimulationTarget {
  readonly id: string;
  readonly description: string;
  /** Localidades solo (`location.mode === "solo"`) e dungeons (`"dungeon"`); o primeiro de cada modo é o padrão. */
  readonly activities: readonly PveActivityDefinition[];
  /**
   * Catálogo de equipamentos do perfil `equipped`. Ausente, vale a regra histórica de `plannedEquipment`
   * (`inventory-0.1.0-experimental.3`); presente, vale `bestEquipment` (`builds.ts`).
   */
  readonly inventory?: InventoryCatalog;
}

/** Expedição solo de Campos Verdes da Alpha (`mvpAlphaContent`); padrão histórico do simulador. */
export const alphaSoloExpedition: PveActivityDefinition = {
  rules: mvpAlphaActivityRules, location: greenFields, combatRules: mvpAlphaRules, content: mvpAlphaContent,
};
/** Covil das Presas da Alpha (`mvpDungeonContent`). */
export const alphaNormalDungeon: PveActivityDefinition = {
  rules: mvpDungeonActivityRules, location: fangDen, combatRules: mvpDungeonRules, content: mvpDungeonContent,
};

/**
 * Definições vigentes para Campos Verdes e o Covil das Presas na API.
 */
export const classGearSoloExpedition: PveActivityDefinition = {
  rules: autoPotionExpeditionRules, location: greenFieldsGear, combatRules: classGearRules, content: classGearContent,
};
export const classGearNormalDungeon: PveActivityDefinition = {
  rules: autoPotionDungeonRules, location: fangDenClassGear, combatRules: classGearRules, content: classGearContent,
};

/**
 * Expedições vigentes no Bosque de Eldoria. As localidades vêm de `eldoriaLocations`, como na API.
 */
export const worldSoloExpeditions: readonly PveActivityDefinition[] = eldoriaLocations.map((location) => ({
  rules: autoPotionExpeditionRules, location, combatRules: worldRules, content: worldContent,
}));

/** Etapa 3e: expedição em ondas de uma localidade no ritmo pedido, como a API a executa. */
export function pacedWaveExpedition(locationId: PacedLocationId, pace: WavePace, beforeBalance = false): PveActivityDefinition {
  if (beforeBalance) return {
    rules: unifiedWaveRules(pace), location: calibratedLocations[locationId][pace], combatRules: unifiedWaveCombatRules,
    content: unifiedContent,
  };
  return {
    rules: rebalancedWaveRules(pace), location: calibratedLocations[locationId][pace], combatRules: rebalancedWaveCombatRules,
    content: rebalancedContent,
  };
}
/** Clareira do Carvalho Oco: o combate único do chefe, com as armas de D-347. */
export const unifiedBossExpedition: PveActivityDefinition = {
  rules: unifiedExpeditionRules, location: hollowOakClearing, combatRules: unifiedRules, content: unifiedContent,
};
export const unifiedRoomDungeon: PveActivityDefinition = {
  rules: unifiedDungeonRules, location: fangDenRooms, combatRules: unifiedWaveCombatRules, content: unifiedContent,
};

export const pacedBossExpedition: PveActivityDefinition = {
  rules: rebalancedExpeditionRules, location: hollowOakClearing, combatRules: rebalancedRules, content: rebalancedContent,
};
/** Covil das Presas em salas de ondas (D-349). */
export const pacedRoomDungeon: PveActivityDefinition = {
  rules: rebalancedDungeonRules, location: fangDenRooms, combatRules: rebalancedWaveCombatRules, content: rebalancedContent,
};

export const defaultSimulationTargetId = "alpha";

export const simulationTargets: readonly SimulationTarget[] = [
  {
    id: defaultSimulationTargetId,
    description: "Alpha: Campos Verdes e Covil das Presas com mvpAlphaContent",
    activities: [alphaSoloExpedition, alphaNormalDungeon],
  },
  {
    id: "class-gear",
    description: "M4.06: equipamentos de classe em Campos Verdes e no Covil das Presas",
    activities: [classGearSoloExpedition, classGearNormalDungeon],
  },
  {
    id: "world",
    description:
      "M4.06: Campos Verdes e Covil com class-gear e as quatro localidades do Bosque de Eldoria com worldContent; equipped usa o inventário vigente",
    activities: [classGearSoloExpedition, classGearNormalDungeon, ...worldSoloExpeditions],
    inventory: currentContent.inventory,
  },
  {
    id: "paced",
    description:
      "Etapa 3e (produção): expedições em ondas no ritmo normal, Clareira em combate único e Covil em salas, com as armas de D-347",
    activities: [...pacedLocationIds.map((id) => pacedWaveExpedition(id, "normal")), pacedBossExpedition, pacedRoomDungeon],
    inventory: currentContent.inventory,
  },
];

export const simulationTargetIds: readonly string[] = simulationTargets.map(({ id }) => id);

export function findSimulationTarget(id: string = defaultSimulationTargetId): SimulationTarget {
  const target = simulationTargets.find((candidate) => candidate.id === id);
  if (target === undefined) throw new RangeError(`Alvo de simulação desconhecido: ${id}. Disponíveis: ${simulationTargetIds.join(", ")}`);
  return target;
}

type Mode = "solo" | "dungeon";

function modeLabel(mode: Mode): string {
  return mode === "solo" ? "solo" : "de dungeon";
}

/** Identificadores das localidades do modo no alvo, na ordem do registro. */
export function locationIds(target: SimulationTarget, mode: Mode): readonly string[] {
  return target.activities.filter(({ location }) => location.mode === mode).map(({ location }) => location.id);
}

/** Definição da localidade `locationId` no modo pedido; sem identificador, a primeira do modo. */
export function resolveActivity(target: SimulationTarget, mode: Mode, locationId?: string): PveActivityDefinition {
  const candidates = target.activities.filter(({ location }) => location.mode === mode);
  const found = locationId === undefined ? candidates[0] : candidates.find(({ location }) => location.id === locationId);
  if (found === undefined) {
    const available = candidates.map(({ location }) => location.id);
    throw new RangeError(
      locationId === undefined
        ? `O alvo ${target.id} não tem localidade ${modeLabel(mode)}`
        : `Localidade ${modeLabel(mode)} desconhecida no alvo ${target.id}: ${locationId}. Disponíveis: ${available.join(", ") || "nenhuma"}`,
    );
  }
  return found;
}

export const resolveSoloActivity = (target: SimulationTarget, locationId?: string) => resolveActivity(target, "solo", locationId);
export const resolveDungeonActivity = (target: SimulationTarget, locationId?: string) =>
  resolveActivity(target, "dungeon", locationId);
