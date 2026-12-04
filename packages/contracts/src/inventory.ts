import { ENHANCEMENT_MAX_LEVEL, equipmentRarities, primaryStatNames, secondaryStatNames } from "@medieval-rpg/game-types";
import { z } from "zod";
import { classId, equipmentSlot } from "./characters.js";
import { decimalString } from "./common.js";

export const statName = z.enum([...primaryStatNames, ...secondaryStatNames]);

export const statModifier = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("flat"), stat: statName, amount: z.int() }),
  /** 1.000 BPS equivalem a um bônus de 10% sobre o valor do atributo. */
  z.object({ kind: z.literal("relative"), stat: statName, bonusBps: z.int() }),
]);

export const equipmentRarity = z.enum(equipmentRarities);

export { ENHANCEMENT_MAX_LEVEL };

/** Nível de aprimoramento da instância, de +0 a +10 (D-313). */
export const enhancementLevel = z.int().min(0).max(ENHANCEMENT_MAX_LEVEL);

export const equipmentInstance = z.object({
  id: z.uuidv7(),
  definitionId: z.string(),
  definitionVersion: z.string(),
  rarity: equipmentRarity,
  /** Aprimoramento da instância; os `modifiers` já o incluem (D-314). */
  enhancementLevel,
  slot: equipmentSlot,
  classes: z.array(classId),
  minimumLevel: z.int().positive(),
  modifiers: z.array(statModifier),
  equipped: z.object({ characterId: z.uuidv7(), slot: equipmentSlot }).nullable(),
});

/**
 * Instância cuja definição ou versão não consta nos catálogos desta versão do servidor. Só o item
 * afetado fica indisponível: não pode ser equipado, mas continua visível e, se equipado, ocupa o slot.
 */
export const unavailableEquipment = z.object({
  id: z.uuidv7(),
  definitionId: z.string(),
  definitionVersion: z.string(),
  rarity: equipmentRarity,
  enhancementLevel,
  equipped: z.object({ characterId: z.uuidv7(), slot: equipmentSlot }).nullable(),
});

export const inventoryStack = z.object({ itemId: z.string(), quantity: decimalString });

export const inventory = z.object({
  gold: decimalString,
  stacks: z.array(inventoryStack),
  equipment: z.array(equipmentInstance),
  unavailableEquipment: z.array(unavailableEquipment),
});

export type StatName = z.infer<typeof statName>;
export type EquipmentRarity = z.infer<typeof equipmentRarity>;
export type StatModifier = z.infer<typeof statModifier>;
export type EquipmentInstance = z.infer<typeof equipmentInstance>;
export type UnavailableEquipment = z.infer<typeof unavailableEquipment>;
export type InventoryStack = z.infer<typeof inventoryStack>;
export type Inventory = z.infer<typeof inventory>;
