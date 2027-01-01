import type { EquipmentAppearance } from "@medieval-rpg/contracts";
import { rebalancedContent, soloReferenceContent, soloReferenceRules, starterWeapons } from "@medieval-rpg/game-content";
import { calculateCharacterStats } from "@medieval-rpg/game-engine";
import { type ClassId, type PrimaryStats, type StatModifier, primaryStatNames } from "@medieval-rpg/game-types";
import { eq, inArray } from "drizzle-orm";
import type { DatabaseTransaction } from "../db/database.service.js";
import { characterEquipment, equipmentInstances } from "../db/schema.js";
import { equipmentDefinition, instanceModifiers } from "../economy/equipment-definition.js";

export interface CombatProfile {
  readonly weaponId: string;
  readonly modifiers: readonly StatModifier[];
  readonly equipmentAppearance: EquipmentAppearance;
}

/** Conteúdo das novas atividades: valida builds e descreve habilidades com as armas atuais do catálogo. */
export const currentCombatContent = rebalancedContent;

/** Ataque básico com a mão principal vazia; coincide com o perfil da arma inicial da classe. */
export function initialWeapon(classId: ClassId): string {
  return starterWeapons[classId];
}

export function allocatedPoints({ strength, intelligence, vitality, agility, spirit }: PrimaryStats): PrimaryStats {
  return { strength, intelligence, vitality, agility, spirit };
}

export function totalAllocated(allocated: PrimaryStats): bigint {
  return primaryStatNames.reduce((total, name) => total + BigInt(allocated[name]), 0n);
}

export function calculateAllocatedStats(
  classId: ClassId, level: number, allocated: PrimaryStats, modifiers: readonly StatModifier[],
) {
  const definition = soloReferenceContent.characters.find((entry) => entry.id === classId);
  if (definition === undefined) throw new Error("Definição experimental da classe ausente.");
  return calculateCharacterStats({ definition, level, allocated }, soloReferenceRules, { permanent: modifiers });
}

function equippedItems(tx: DatabaseTransaction, characterIds: readonly string[]) {
  return tx.select({
    characterId: characterEquipment.characterId, slot: characterEquipment.slot,
    definitionId: equipmentInstances.definitionId, definitionVersion: equipmentInstances.definitionVersion,
    rarity: equipmentInstances.rarity, enhancementLevel: equipmentInstances.enhancementLevel,
    enhancementRulesVersion: equipmentInstances.enhancementRulesVersion,
  }).from(characterEquipment).innerJoin(equipmentInstances, eq(equipmentInstances.id, characterEquipment.equipmentId))
    .where(inArray(characterEquipment.characterId, [...characterIds])).orderBy(characterEquipment.slot);
}

/** Arma do slot principal e modificadores de todo o equipamento, na ordem dos slots. */
export async function readCombatProfiles(
  tx: DatabaseTransaction, characters: readonly { id: string; classId: ClassId }[],
): Promise<Map<string, CombatProfile>> {
  const items = characters.length === 0 ? [] : await equippedItems(tx, characters.map(({ id }) => id));
  return new Map(characters.map(({ id, classId }) => {
    let weaponId: string | undefined = initialWeapon(classId);
    const modifiers: StatModifier[] = [];
    const equipmentAppearance: EquipmentAppearance = [];
    for (const item of items.filter(({ characterId }) => characterId === id)) {
      const definition = equipmentDefinition(item);
      if (definition === undefined) throw new Error("Definição do equipamento indisponível.");
      if (item.slot === "main-hand") weaponId = definition.weaponId;
      const itemModifiers = instanceModifiers(item);
      if (itemModifiers === undefined) throw new Error("Atributos do equipamento indisponíveis.");
      modifiers.push(...itemModifiers);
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
