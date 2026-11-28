export const equipmentSlots = [
  "main-hand", "off-hand", "head", "chest", "legs", "feet", "neck", "ring",
] as const;

export type EquipmentSlot = (typeof equipmentSlots)[number];
