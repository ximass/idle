import { BPS_SCALE, classIds, equipmentSlots, MAX_SKILL_RANK, weaponFamilies } from "@medieval-rpg/game-types";
import { z } from "zod";
import { decimalString, entityId } from "./common.js";

export { MAX_SKILL_RANK };

export const characterSlots = Object.freeze([1, 2, 3] as const);

export const classId = z.enum(classIds);
export const equipmentSlot = z.enum(equipmentSlots);
export const weaponFamily = z.enum(weaponFamilies);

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

export const skillId = z.string().regex(/^[a-z][a-z0-9-]{0,63}$/);
const skillRank = z.int().min(1).max(MAX_SKILL_RANK);
export const skillRankRequest = z.strictObject({ rank: skillRank });

export const characterSkillProgress = z.object({
  availablePoints: points,
  skills: z.array(z.object({
    id: skillId,
    name: z.string(),
    kind: z.enum(["active", "passive", "ultimate"]),
    specializationId: z.string(),
    requiredLevel: z.int().positive(),
    allowedWeaponIds: z.array(z.string()).optional(),
    allowedWeaponFamilies: z.array(weaponFamily).optional(),
    rank: z.int().min(0).max(MAX_SKILL_RANK),
  })),
});

const skillCondition = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("always") }),
  z.strictObject({ kind: z.enum(["self-hp-below", "ally-hp-below"]), thresholdBps: z.int().min(0).max(BPS_SCALE) }),
]);
const buildAction = z.strictObject({ skillId, condition: skillCondition });
export const buildMode = z.enum(["pve", "pvp"]);
export const skillLoadout = z.strictObject({
  actions: z.array(buildAction).max(4),
  passives: z.array(skillId).max(2),
});
export const skillLoadoutRequest = skillLoadout.extend({ revision: points });

export const characterBuild = z.object({
  id: z.uuidv7(),
  mode: buildMode,
  revision: points,
  weaponId: z.string(),
  actions: z.array(buildAction.extend({ rank: skillRank })),
  passives: z.array(z.strictObject({ skillId, rank: skillRank })),
});

export const characterDetail = character.extend({ builds: z.array(characterBuild) });

export const pointResetKind = z.enum(["attributes", "skills"]);
export const pointResetRequest = z.strictObject({ quote: z.string().regex(/^[a-f0-9]{64}$/) });
export const pointResetQuote = pointResetRequest.extend({
  points,
  goldCost: decimalString,
  goldBalance: decimalString,
  affectsPve: z.boolean(),
});

export type ClassId = z.infer<typeof classId>;
export type EquipmentSlot = z.infer<typeof equipmentSlot>;
export type WeaponFamily = z.infer<typeof weaponFamily>;
export type CreateCharacterRequest = z.input<typeof createCharacterRequest>;
export type AttributeAllocationRequest = z.infer<typeof attributeAllocationRequest>;
export type PrimaryStats = z.infer<typeof primaryStats>;
export type SecondaryStats = z.infer<typeof secondaryStats>;
export type Character = z.infer<typeof character>;
export type CharacterDetail = z.infer<typeof characterDetail>;
export type BuildMode = z.infer<typeof buildMode>;
export type CharacterBuild = z.infer<typeof characterBuild>;
export type CharacterSkillProgress = z.infer<typeof characterSkillProgress>;
export type SkillLoadoutRequest = z.infer<typeof skillLoadoutRequest>;
export type PointResetKind = z.infer<typeof pointResetKind>;
export type PointResetQuote = z.infer<typeof pointResetQuote>;
