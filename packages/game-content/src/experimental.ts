import type {
  ActionSkillRankDefinition,
  CharacterDefinition,
  CombatContent,
  GameRules,
  MonsterDefinition,
  PassiveSkillRankDefinition,
  PveSoloInput,
} from "@medieval-rpg/game-types";
import { classGrowthPerLevel } from "./class-growth.js";

export function freezeFixture<T extends object>(fixture: T): T {
  const values: unknown[] = Object.values(fixture);
  for (const value of values) {
    if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
      freezeFixture(value);
    }
  }
  return Object.freeze(fixture);
}

const contentVersion = "0.1.0-experimental.1";

// Bases, armas, custos, tempos e coeficientes são experimentais. O crescimento segue D-157.
const mage: CharacterDefinition = {
  id: "mage",
  baseStats: { strength: 6, intelligence: 12, vitality: 8, agility: 6, spirit: 10 },
  growthPerLevel: classGrowthPerLevel.mage,
  specializations: ["fire", "ice", "arcane"],
};

const wolf: MonsterDefinition = {
  id: "wild-wolf",
  level: 1,
  primaryStats: { strength: 7, intelligence: 0, vitality: 4, agility: 8, spirit: 1 },
  secondaryStats: {
    maxHp: 125,
    maxMp: 0,
    physicalAttack: 24,
    magicAttack: 0,
    physicalDefense: 8,
    magicDefense: 2,
    attackSpeedBonusBps: 500,
    evasionChanceBps: 125,
    healingPower: 0,
    manaRegenBpsPerSecond: 0,
    criticalChanceBps: 500,
    blockChanceBps: 0,
  },
  build: { weaponId: "wolf-bite", actions: [], passives: [] },
};

export const experimentalRules = freezeFixture<GameRules>({
  versions: { engineVersion: "0.1.0-experimental.3", contentVersion, schemaVersion: 1 },
  // Coeficientes de referência da seção 9.10.2.
  attributes: {
    maxHp: { base: 100, perPoint: 12 },
    maxMp: { base: 60, perPoint: 4 },
    physicalAttack: { base: 10, perPoint: 2 },
    magicAttack: { base: 10, perPoint: 2 },
    physicalDefense: { base: 0, perPoint: 2 },
    magicDefense: { base: 0, perPoint: 2 },
    healingPower: { base: 10, perPoint: 2 },
    attackSpeed: { capBps: 10_000, halfPoint: 150 },
    evasion: { capBps: 2_500, halfPoint: 150 },
    manaRegen: { baseBpsPerSecond: 25, spiritBonus: { capBps: 150, halfPoint: 150 } },
  },
  mitigation: { capBps: 7_500, halfPoint: 200 },
  minBasicAttackIntervalMs: 250,
  hit: { baseChanceBps: 9_500, minChanceBps: 6_500, maxChanceBps: 9_900 },
  critical: { baseChanceBps: 500, maxChanceBps: 4_500, damageMultiplierBps: 15_000 },
  block: { maxChanceBps: 4_000, reductionBps: 3_000 },
});

export const experimentalContent = freezeFixture<CombatContent>({
  contentVersion,
  characters: [
    {
      id: "warrior",
      baseStats: { strength: 12, intelligence: 6, vitality: 12, agility: 8, spirit: 6 },
      growthPerLevel: classGrowthPerLevel.warrior,
      specializations: ["defense", "offense", "tactics"],
    },
    mage,
    {
      id: "cleric",
      baseStats: { strength: 6, intelligence: 10, vitality: 8, agility: 6, spirit: 12 },
      growthPerLevel: classGrowthPerLevel.cleric,
      specializations: ["healing", "holy-damage", "blessings"],
    },
  ],
  weapons: [
    {
      id: "training-sword",
      basicDamageType: "physical",
      baseDamage: 6,
      baseAttackIntervalMs: 1_800,
    },
    {
      id: "apprentice-staff",
      basicDamageType: "magic",
      baseDamage: 5,
      baseAttackIntervalMs: 2_100,
    },
    { id: "acolyte-mace", basicDamageType: "physical", baseDamage: 5, baseAttackIntervalMs: 2_000 },
    { id: "wolf-bite", basicDamageType: "physical", baseDamage: 4, baseAttackIntervalMs: 1_600 },
  ],
  skills: [
    {
      id: "iron-skin",
      kind: "passive",
      owner: { kind: "class", classId: "warrior", specializationId: "defense" },
      requiredLevel: 1,
      ranks: [2, 4, 6, 8, 10].map<PassiveSkillRankDefinition>((amount) => ({
        rules: [
          { kind: "stat-modifier", modifier: { kind: "flat", stat: "physicalDefense", amount } },
        ],
      })),
    },
    {
      id: "fireball",
      kind: "active",
      owner: { kind: "class", classId: "mage", specializationId: "fire" },
      requiredLevel: 1,
      allowedWeaponIds: ["apprentice-staff"],
      target: "enemy",
      ranks: [12_000, 13_000, 14_000, 15_000, 16_000].map<ActionSkillRankDefinition>(
        (powerMultiplierBps) => ({
          manaCost: { flat: 5, maxMpCostBps: 250 },
          cooldownMs: 4_500,
          castTimeMs: 750,
          effects: [{ kind: "damage", damageType: "magic", flatDamage: 3, powerMultiplierBps }],
        }),
      ),
    },
    {
      id: "heal",
      kind: "active",
      owner: { kind: "class", classId: "cleric", specializationId: "healing" },
      requiredLevel: 1,
      target: "lowest-hp-ally",
      ranks: [10_000, 11_000, 12_000, 13_000, 14_000].map<ActionSkillRankDefinition>(
        (powerMultiplierBps) => ({
          manaCost: { flat: 7, maxMpCostBps: 300 },
          cooldownMs: 6_000,
          castTimeMs: 1_000,
          effects: [{ kind: "heal", flatHealing: 4, powerMultiplierBps }],
        }),
      ),
    },
  ],
  monsters: [wolf],
});

export const experimentalPveSolo = freezeFixture<PveSoloInput>({
  mode: "pve-solo",
  versions: experimentalRules.versions,
  seed: "experimental-mage-vs-wolf",
  maxDurationMs: 60_000,
  players: [
    {
      kind: "character",
      id: "fixture-mage",
      classId: "mage",
      level: 1,
      position: "front",
      primaryStats: mage.baseStats,
      // Atributos efetivos da fixture de referência.
      secondaryStats: {
        maxHp: 196,
        maxMp: 108,
        physicalAttack: 22,
        magicAttack: 34,
        physicalDefense: 16,
        magicDefense: 20,
        attackSpeedBonusBps: 385,
        evasionChanceBps: 96,
        healingPower: 30,
        manaRegenBpsPerSecond: 34,
        criticalChanceBps: 500,
        blockChanceBps: 0,
      },
      resources: { hp: 180, mp: 90 },
      build: {
        weaponId: "apprentice-staff",
        actions: [{ skillId: "fireball", rank: 1, condition: { kind: "always" } }],
        passives: [],
      },
    },
  ],
  enemies: [
    {
      kind: "monster",
      id: "fixture-wolf",
      monsterId: wolf.id,
      level: wolf.level,
      position: "front",
      primaryStats: wolf.primaryStats,
      secondaryStats: wolf.secondaryStats,
      resources: { hp: wolf.secondaryStats.maxHp, mp: wolf.secondaryStats.maxMp },
      build: wolf.build,
    },
  ],
  consumables: [],
});
