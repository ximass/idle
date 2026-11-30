export const equipmentSlots = [
  "main-hand", "off-hand", "head", "chest", "legs", "feet", "neck", "ring",
] as const;

export type EquipmentSlot = (typeof equipmentSlots)[number];

/** Raridades aprovadas (D-077), em ordem crescente. A raridade pertence à instância. */
export const equipmentRarities = ["common", "uncommon", "rare", "epic", "legendary"] as const;

export type EquipmentRarity = (typeof equipmentRarities)[number];
