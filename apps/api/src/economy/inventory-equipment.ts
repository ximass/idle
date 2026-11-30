import type { equipmentInstance, unavailableEquipment } from "@medieval-rpg/contracts";
import type { z } from "zod";
import { equipmentDefinition, instanceModifiers } from "./equipment-definition.js";

type InventoryRow = z.input<typeof unavailableEquipment>;
type KnownEquipment = z.input<typeof equipmentInstance>;

export interface DescribedEquipment {
  readonly equipment: KnownEquipment[];
  readonly unavailableEquipment: InventoryRow[];
}

/**
 * Anexa requisitos da definição versionada e os modificadores da instância, já com a raridade. Uma instância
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
    const { slot, classes, minimumLevel } = definition;
    equipment.push({ ...row, slot, classes: [...classes], minimumLevel, modifiers: instanceModifiers(row) ?? [] });
  }
  return { equipment, unavailableEquipment: unavailable };
}
