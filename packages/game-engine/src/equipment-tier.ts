import type { EquipmentTierBand } from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";

/**
 * Índice (a partir de zero) do patamar de um item: o último cujo `minimumLevel` não excede o nível mínimo do item.
 * Os patamares precisam estar em ordem crescente e o primeiro começa no nível 1 (`validateEquipmentTiers`).
 */
export function equipmentTierIndex(tiers: readonly EquipmentTierBand[], itemMinimumLevel: number): number {
  integer(itemMinimumLevel, "itemMinimumLevel", 1);
  let index = -1;
  for (const [candidate, tier] of tiers.entries()) {
    if (tier.minimumLevel <= itemMinimumLevel) index = candidate;
  }
  requireValue(index >= 0, "itemMinimumLevel", "nenhum patamar cobre o nível mínimo do item");
  return index;
}

/** Valida a lista de patamares: não vazia, começa no nível 1 e cresce estritamente. */
export function validateEquipmentTiers(tiers: readonly EquipmentTierBand[], field: string): void {
  requireValue(Array.isArray(tiers) && tiers.length >= 1 && tiers.length <= 16, field, "esperados de 1 a 16 patamares");
  let previous = 0;
  for (const [index, tier] of tiers.entries()) {
    const minimumLevel = integer(tier.minimumLevel, `${field}[${index}].minimumLevel`, 1);
    requireValue(index > 0 || minimumLevel === 1, `${field}[0].minimumLevel`, "o primeiro patamar começa no nível 1");
    requireValue(minimumLevel > previous, `${field}[${index}].minimumLevel`, "patamares precisam crescer estritamente");
    previous = minimumLevel;
  }
}
