export const equipmentSlots = [
  "main-hand", "off-hand", "head", "chest", "legs", "feet", "neck", "ring",
] as const;

export type EquipmentSlot = (typeof equipmentSlots)[number];

/** Raridades aprovadas (D-077), em ordem crescente. A raridade pertence à instância. */
export const equipmentRarities = ["common", "uncommon", "rare", "epic", "legendary"] as const;

export type EquipmentRarity = (typeof equipmentRarities)[number];

/**
 * Arredondamento do bônus de raridade: `truncate` (em direção a zero) mantém os catálogos até a
 * `inventory-0.1.0-experimental.5`; `nearest` arredonda metades para longe de zero.
 */
export type RarityRounding = "truncate" | "nearest";
