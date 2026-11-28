import type { equipmentInstance, unavailableEquipment } from "@medieval-rpg/contracts";
import type { z } from "zod";
import { equipmentDefinition } from "./equipment-definition.js";

type InventoryRow = z.input<typeof unavailableEquipment>;
type KnownEquipment = z.input<typeof equipmentInstance>;

export interface DescribedEquipment {
  readonly equipment: KnownEquipment[];
  readonly unavailableEquipment: InventoryRow[];
}

/**
 * Anexa requisitos e modificadores públicos da definição versionada de cada instância. Uma instância
 * cuja definição ou versão não consta nos catálogos é separada, sem derrubar a listagem inteira.
 */
export function describeEquipment(rows: readonly InventoryRow[]): DescribedEquipment {
  const equipment: KnownEquipment[] = [];
  const unavailable: InventoryRow[] = [];
  for (const row of rows) {
    const definition = equipmentDefinition(row);
    if (definition === undefined) {
      unavailable.push(row);
      continue;
    }
    const { slot, classes, minimumLevel, modifiers = [] } = definition;
    equipment.push({ ...row, slot, classes: [...classes], minimumLevel, modifiers: [...modifiers] });
  }
  return { equipment, unavailableEquipment: unavailable };
}
