import type { equipmentInstance, unavailableEquipment } from "@medieval-rpg/contracts";
import { eligibleEquipmentClasses } from "@medieval-rpg/game-content";
import type { z } from "zod";
import { equipmentDefinition, instanceModifiers } from "./equipment-definition.js";

type InventoryRow = z.input<typeof unavailableEquipment>;
/** Linha do inventário com a versão das regras de aprimoramento, que resolve os atributos e não é publicada. */
type StoredRow = InventoryRow & { enhancementRulesVersion?: string | null };
type KnownEquipment = z.input<typeof equipmentInstance>;

export interface DescribedEquipment {
  readonly equipment: KnownEquipment[];
  readonly unavailableEquipment: InventoryRow[];
}

/**
 * Anexa requisitos da definição versionada e os modificadores da instância, já com a raridade e o aprimoramento. Uma
 * instância cuja definição, versão do catálogo ou versão das regras de aprimoramento não consta nesta versão do servidor
 * é separada, sem derrubar a listagem inteira.
 */
export function describeEquipment(rows: readonly StoredRow[]): DescribedEquipment {
  const equipment: KnownEquipment[] = [];
  const unavailable: InventoryRow[] = [];
  for (const { enhancementRulesVersion, ...row } of rows) {
    const definition = equipmentDefinition(row);
    const modifiers = instanceModifiers({ ...row, enhancementRulesVersion });
    if (definition === undefined || modifiers === undefined) {
      unavailable.push(row);
      continue;
    }
    const { slot, minimumLevel } = definition;
    equipment.push({ ...row, slot, classes: eligibleEquipmentClasses(definition.classes), minimumLevel, modifiers });
  }
  return { equipment, unavailableEquipment: unavailable };
}
