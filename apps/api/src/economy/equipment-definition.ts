import { experimentalInventoryCatalogs } from "@medieval-rpg/game-content";
import { equipmentModifiers } from "@medieval-rpg/game-engine";
import type { EquipmentRarity, StatModifier } from "@medieval-rpg/game-types";

interface InstanceRef {
  definitionId: string;
  definitionVersion: string;
}

export function equipmentDefinition({ definitionId, definitionVersion }: InstanceRef) {
  const catalog = experimentalInventoryCatalogs.find(({ version }) => version === definitionVersion);
  return catalog?.equipment.find(({ id }) => id === definitionId);
}

/** Atributos da instância: modificadores da definição versionada ampliados pela raridade (D-297). */
export function instanceModifiers(row: InstanceRef & { rarity: EquipmentRarity }): StatModifier[] | undefined {
  const catalog = experimentalInventoryCatalogs.find(({ version }) => version === row.definitionVersion);
  const definition = catalog?.equipment.find(({ id }) => id === row.definitionId);
  if (catalog === undefined || definition === undefined) return undefined;
  return equipmentModifiers(definition.modifiers ?? [], row.rarity, catalog.rarityBonusBps);
}
