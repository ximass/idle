import type { EquipmentAppearance } from "@medieval-rpg/contracts";
import type { ClassId, PrimaryStats, StatModifier } from "@medieval-rpg/game-types";
import { eq, inArray } from "drizzle-orm";
import type { DatabaseTransaction } from "../db/database.service.js";
import { characterEquipment, equipmentInstances } from "../db/schema.js";
import { equipmentDefinition } from "../economy/equipment-definition.js";

const initialWeapons = new Map<ClassId, string>([
  ["warrior", "training-sword"],
  ["mage", "apprentice-staff"],
  ["cleric", "acolyte-mace"],
]);

export interface CombatProfile {
  readonly weaponId: string;
  readonly modifiers: readonly StatModifier[];
  readonly equipmentAppearance: EquipmentAppearance;
}

export function initialWeapon(classId: ClassId) {
  return initialWeapons.get(classId);
}

export function allocatedPoints({ strength, intelligence, vitality, agility, spirit }: PrimaryStats): PrimaryStats {
  return { strength, intelligence, vitality, agility, spirit };
}

function equippedItems(tx: DatabaseTransaction, characterIds: readonly string[]) {
  return tx.select({
    characterId: characterEquipment.characterId, slot: characterEquipment.slot,
    definitionId: equipmentInstances.definitionId, definitionVersion: equipmentInstances.definitionVersion,
  }).from(characterEquipment).innerJoin(equipmentInstances, eq(equipmentInstances.id, characterEquipment.equipmentId))
    .where(inArray(characterEquipment.characterId, [...characterIds])).orderBy(characterEquipment.slot);
}

/** Arma do slot principal e modificadores de todo o equipamento, na ordem dos slots. */
export async function readCombatProfiles(
  tx: DatabaseTransaction, characters: readonly { id: string; classId: ClassId }[],
): Promise<Map<string, CombatProfile>> {
  const items = characters.length === 0 ? [] : await equippedItems(tx, characters.map(({ id }) => id));
  return new Map(characters.map(({ id, classId }) => {
    let weaponId = initialWeapon(classId);
    const modifiers: StatModifier[] = [];
    const equipmentAppearance: EquipmentAppearance = [];
    for (const item of items.filter(({ characterId }) => characterId === id)) {
      const definition = equipmentDefinition(item);
      if (definition === undefined) throw new Error("Definição do equipamento indisponível.");
      if (item.slot === "main-hand") weaponId = definition.weaponId;
      modifiers.push(...(definition.modifiers ?? []));
      const { slot, definitionId, definitionVersion } = item;
      equipmentAppearance.push({ slot, definitionId, definitionVersion });
    }
    if (weaponId === undefined) throw new Error("Definição da arma indisponível.");
    return [id, { weaponId, modifiers, equipmentAppearance }];
  }));
}

export async function readCombatProfile(tx: DatabaseTransaction, characterId: string, classId: ClassId): Promise<CombatProfile> {
  const profile = (await readCombatProfiles(tx, [{ id: characterId, classId }])).get(characterId);
  if (profile === undefined) throw new Error("Perfil de combate indisponível.");
  return profile;
}
