import { classIds, equipmentSlots } from "@medieval-rpg/game-types";
import { z } from "zod";
import { decimalString, entityId } from "./common.js";

export const characterSlots = Object.freeze([1, 2, 3] as const);

export const classId = z.enum(classIds);
export const equipmentSlot = z.enum(equipmentSlots);

export const characterName = z.string().trim().min(1).max(32)
  .refine((value) => value.isWellFormed() && !/[\p{Cc}]/u.test(value));

export const createCharacterRequest = z.strictObject({
  name: characterName,
  classId,
  slot: z.int().min(1).max(3),
});

const points = z.int().nonnegative();
const stat = z.int();

export const primaryStats = z.object({
  strength: stat, intelligence: stat, vitality: stat, agility: stat, spirit: stat,
});

/** Atributos com sufixo `Bps` usam pontos-base (10.000 = 100%). */
export const secondaryStats = z.object({
  maxHp: stat,
  maxMp: stat,
  physicalAttack: stat,
  magicAttack: stat,
  physicalDefense: stat,
  magicDefense: stat,
  attackSpeedBonusBps: stat,
  evasionChanceBps: stat,
  healingPower: stat,
  manaRegenBpsPerSecond: stat,
  criticalChanceBps: stat,
  blockChanceBps: stat,
});

/** Total investido em cada atributo; preserva os pontos já aplicados. */
export const attributeAllocationRequest = z.strictObject({
  strength: points, intelligence: points, vitality: points, agility: points, spirit: points,
});

export const equipRequest = z.strictObject({ equipmentId: entityId });

export const character = z.object({
  id: z.uuidv7(),
  classId,
  name: z.string(),
  slot: z.int().min(1).max(3),
  level: z.int().positive(),
  experience: decimalString,
  resources: z.object({ hp: z.int().nonnegative(), mp: z.int().nonnegative() }),
  attributes: z.object({
    allocated: primaryStats,
    availablePoints: points,
    primaryStats,
    secondaryStats,
  }),
});

export const characterList = z.array(character);

export const characterBuild = z.object({
  id: z.uuidv7(),
  mode: z.enum(["pve", "pvp"]),
  revision: points,
  weaponId: z.string(),
});

export const characterDetail = character.extend({ builds: z.array(characterBuild) });

export type ClassId = z.infer<typeof classId>;
export type EquipmentSlot = z.infer<typeof equipmentSlot>;
export type CreateCharacterRequest = z.input<typeof createCharacterRequest>;
export type AttributeAllocationRequest = z.infer<typeof attributeAllocationRequest>;
export type PrimaryStats = z.infer<typeof primaryStats>;
export type SecondaryStats = z.infer<typeof secondaryStats>;
export type Character = z.infer<typeof character>;
export type CharacterDetail = z.infer<typeof characterDetail>;
