/** Quando um combate usa o mapa da localidade e quando fica no campo fixo de 512 × 288. Só apresentação. */
import type { ReplayCombatant } from "@medieval-rpg/contracts";
import { battlefieldForMonsters, defaultBattlefield } from "../replay/sprites";
import { hasFieldMap } from "./registry";

/** Única dungeon com mapa; as salas seguem as âncoras de `route`. */
export const dungeonMapLocation = "fang-den";
/** Localidade sem ondas cujo combate único (o chefe) também acontece no mapa do replay. */
const singleBossLocation = "hollow-oak-clearing";

/**
 * Ao vivo: a expedição solo usa o mapa do local; o trio, só o do Covil. Uma dungeon em andamento no formato anterior
 * (encontro sem ondas) continua no campo fixo.
 */
export function liveMapLocation(locationId: string | null | undefined, trio: boolean, encounterWaves: boolean | undefined): string | undefined {
  if (!hasFieldMap(locationId)) return undefined;
  if (trio) return locationId === dungeonMapLocation && encounterWaves !== false ? locationId : undefined;
  return locationId === dungeonMapLocation ? undefined : locationId;
}

type Fighter = Pick<ReplayCombatant, "side" | "monsterId">;

/**
 * No replay, a localidade vem da atividade conhecida ou, sem ela, dos monstros. Só trechos de ondas e o chefe solo vão
 * para o mapa; a arena (sem monstros) e os combates antigos ficam no campo fixo.
 */
export function replayMapLocation(locationId: string | null | undefined, combatants: readonly Fighter[], waves: boolean): string | undefined {
  const monsters = combatants.filter(({ side }) => side === "enemy").map(({ monsterId }) => monsterId);
  if (!monsters.some(id => id !== null)) return undefined;
  const inferred = battlefieldForMonsters(monsters) ?? defaultBattlefield;
  const location = hasFieldMap(locationId) ? locationId : inferred === defaultBattlefield ? "green-fields" : inferred;
  const trio = combatants.filter(({ side }) => side === "player").length > 1;
  if (trio) return location === dungeonMapLocation && waves ? location : undefined;
  if (location === dungeonMapLocation) return undefined;
  return waves || location === singleBossLocation ? location : undefined;
}

/**
 * Sala (0 a 3) de um combate do Covil que não informa a etapa, como o replay: o chefe pelo Presa Ancestral e as demais
 * pelo número de javalis. É só a escolha do canto da caverna desenhado.
 */
export function dungeonRoomOf(combatants: readonly Fighter[]): number {
  if (combatants.some(({ monsterId }) => monsterId === "ancient-tusk")) return 3;
  return Math.min(2, combatants.filter(({ monsterId }) => monsterId === "bristleback-boar").length);
}
