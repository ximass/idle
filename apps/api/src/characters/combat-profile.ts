import type { ClassId, PrimaryStats } from "@medieval-rpg/game-types";
import { and, eq } from "drizzle-orm";
import type { DatabaseTransaction } from "../db/database.service.js";
import { characterEquipment, equipmentInstances } from "../db/schema.js";
import { equipmentDefinition } from "../economy/equipment-definition.js";

const initialWeapons = new Map<ClassId, string>([
  ["warrior", "training-sword"],
  ["mage", "apprentice-staff"],
  ["cleric", "acolyte-mace"],
]);

export function initialWeapon(classId: ClassId) {
  return initialWeapons.get(classId);
}

export function allocatedPoints({ strength, intelligence, vitality, agility, spirit }: PrimaryStats): PrimaryStats {
  return { strength, intelligence, vitality, agility, spirit };
}

export async function readCombatWeapon(tx: DatabaseTransaction, characterId: string, classId: ClassId): Promise<string> {
  const [mainHand] = await tx.select({
    definitionId: equipmentInstances.definitionId, definitionVersion: equipmentInstances.definitionVersion,
  }).from(characterEquipment).innerJoin(equipmentInstances, eq(equipmentInstances.id, characterEquipment.equipmentId))
    .where(and(eq(characterEquipment.characterId, characterId), eq(characterEquipment.slot, "main-hand")));
  const weaponId = mainHand === undefined ? initialWeapon(classId) : equipmentDefinition(mainHand)?.weaponId;
  if (weaponId === undefined) throw new Error("Definição da arma indisponível.");
  return weaponId;
}
