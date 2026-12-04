import { eligibleEquipmentClasses, experimentalInventoryCatalogs } from "@medieval-rpg/game-content";
import type { ClassId, EquipmentSlot } from "@medieval-rpg/game-types";

export interface CatalogFilter {
  readonly slot?: EquipmentSlot | undefined;
  readonly classId?: ClassId | undefined;
  readonly maxRequiredLevel?: number | undefined;
}

/**
 * IDs das definições de equipamento que passam nos filtros que só o catálogo conhece: slot, classe elegível (D-311) e nível
 * mínimo. Cada ID vale pela definição do catálogo mais recente que o traz; nenhum ID mudou de slot, classes ou nível entre as
 * versões publicadas (conferido em `market-browse.integration.ts`). `undefined` quando nenhum filtro de catálogo foi pedido.
 */
export function matchingDefinitionIds(filter: CatalogFilter): string[] | undefined {
  const { slot, classId, maxRequiredLevel } = filter;
  if (slot === undefined && classId === undefined && maxRequiredLevel === undefined) return undefined;
  const latest = new Map<string, (typeof experimentalInventoryCatalogs)[number]["equipment"][number]>();
  for (const catalog of experimentalInventoryCatalogs) for (const definition of catalog.equipment) latest.set(definition.id, definition);
  return [...latest.values()].filter((definition) =>
    (slot === undefined || definition.slot === slot)
    && (classId === undefined || eligibleEquipmentClasses(definition.classes).includes(classId))
    && (maxRequiredLevel === undefined || definition.minimumLevel <= maxRequiredLevel)).map(({ id }) => id);
}
