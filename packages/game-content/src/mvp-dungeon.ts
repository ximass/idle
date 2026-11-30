import type {
  ActionSkillDefinition,
  CombatContent,
  DungeonDefinition,
  EffectDefinition,
  GameRules,
  MonsterDefinition,
  PveActivityRules,
  SecondaryStats,
} from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { mvpAlphaContent, mvpAlphaPartyRules, mvpAlphaRules } from "./mvp-alpha-combat.js";

// Dungeon Normal da Alpha (D-290, D-291). Monstros, coeficientes e loot são experimentais.
const contentVersion = "0.1.0-experimental.10";

function monsterSkill(
  id: string, target: ActionSkillDefinition["target"], cooldownMs: number, castTimeMs: number,
  effects: (rank: number) => readonly EffectDefinition[],
): ActionSkillDefinition {
  return {
    id, owner: { kind: "monster" }, target, kind: "active", requiredLevel: 1,
    ranks: [1, 2, 3, 4, 5].map((rank) => ({
      manaCost: { flat: 0, maxMpCostBps: 0 }, cooldownMs, castTimeMs, effects: effects(rank),
    })),
  };
}

const gore = monsterSkill("bristleback-gore", "enemy", 8_000, 0, (rank) => [
  { kind: "periodic", tickEveryMs: 1_000, durationMs: 4_100,
    effect: { kind: "damage", damageType: "physical", flatDamage: 3 + rank, powerMultiplierBps: 2_500 } },
]);

const tuskSweep = monsterSkill("ancient-tusk-sweep", "all-enemies", 9_000, 1_500, (rank) => [
  { kind: "damage", damageType: "physical", flatDamage: 6 + 2 * rank, powerMultiplierBps: 7_000 },
]);

const tremorCharge = monsterSkill("ancient-tusk-charge", "rear-enemy", 14_000, 1_000, (rank) => [
  { kind: "damage", damageType: "physical", flatDamage: 8 + 2 * rank, powerMultiplierBps: 9_000 },
  { kind: "control", control: "stun", durationMs: 1_500 },
]);

function stats(values: Partial<SecondaryStats> & Pick<SecondaryStats, "maxHp" | "physicalAttack">): SecondaryStats {
  return {
    maxMp: 0, magicAttack: 0, physicalDefense: 0, magicDefense: 0, attackSpeedBonusBps: 0, evasionChanceBps: 0,
    healingPower: 0, manaRegenBpsPerSecond: 0, criticalChanceBps: 500, blockChanceBps: 0, ...values,
  };
}

const denWolf: MonsterDefinition = {
  id: "den-wolf",
  level: 6,
  primaryStats: { strength: 12, intelligence: 0, vitality: 9, agility: 12, spirit: 1 },
  secondaryStats: stats({
    maxHp: 130, physicalAttack: 15, physicalDefense: 14, magicDefense: 8, attackSpeedBonusBps: 500, evasionChanceBps: 250,
  }),
  build: { weaponId: "wolf-bite", actions: [], passives: [] },
};

const bristleback: MonsterDefinition = {
  id: "bristleback-boar",
  level: 7,
  primaryStats: { strength: 16, intelligence: 0, vitality: 16, agility: 4, spirit: 2 },
  secondaryStats: stats({ maxHp: 260, physicalAttack: 17, physicalDefense: 26, magicDefense: 12 }),
  build: { weaponId: "boar-tusk", actions: [{ skillId: gore.id, rank: 1, condition: { kind: "always" } }], passives: [] },
};

const ancientTusk: MonsterDefinition = {
  id: "ancient-tusk",
  level: 9,
  primaryStats: { strength: 24, intelligence: 0, vitality: 28, agility: 6, spirit: 4 },
  secondaryStats: stats({ maxHp: 810, physicalAttack: 15, physicalDefense: 32, magicDefense: 18, blockChanceBps: 500 }),
  build: {
    weaponId: "boar-tusk",
    actions: [
      { skillId: tremorCharge.id, rank: 1, condition: { kind: "always" } },
      { skillId: tuskSweep.id, rank: 1, condition: { kind: "always" } },
    ],
    passives: [],
  },
};

export const mvpDungeonContent = freezeFixture<CombatContent>({
  ...mvpAlphaContent,
  contentVersion,
  skills: [...mvpAlphaContent.skills, gore, tuskSweep, tremorCharge],
  monsters: [...mvpAlphaContent.monsters, denWolf, bristleback, ancientTusk],
});

export const mvpDungeonRules = freezeFixture<GameRules>({
  ...mvpAlphaRules,
  versions: { ...mvpAlphaRules.versions, contentVersion },
});

/** Regras do trio da M3.03 aplicadas entre etapas e entre runs (D-291). */
export const mvpDungeonActivityRules = freezeFixture<PveActivityRules>({
  ...mvpAlphaPartyRules,
  version: "pve-dungeon-0.1.0-experimental.1",
});

const potion = { kind: "stack", itemId: "minor-health-potion", quantity: 1 } as const;

export const fangDen = freezeFixture<DungeonDefinition>({
  id: "fang-den",
  mode: "dungeon",
  minimumLevel: 6,
  // Meta de D-292: o dobro de ouro e de itens por personagem-hora em relação à expedição solo do mesmo nível.
  stages: [
    {
      monsterId: "den-wolf", allies: ["den-wolf", "den-wolf"],
      gold: { min: 16, max: 27 },
      drops: [{ kind: "stack", itemId: "wolf-pelt", chanceBps: 8_000, quantity: 5 }, { ...potion, chanceBps: 2_500 }],
    },
    {
      monsterId: "bristleback-boar", allies: ["den-wolf", "den-wolf"],
      gold: { min: 21, max: 37 },
      drops: [
        { kind: "stack", itemId: "boar-tusk", chanceBps: 8_000, quantity: 4 },
        { kind: "stack", itemId: "wolf-pelt", chanceBps: 8_000, quantity: 2 },
        { ...potion, chanceBps: 2_500 },
      ],
    },
    {
      monsterId: "bristleback-boar", allies: ["bristleback-boar", "den-wolf"],
      gold: { min: 27, max: 43 },
      drops: [
        { kind: "stack", itemId: "boar-tusk", chanceBps: 8_000, quantity: 5 },
        { kind: "stack", itemId: "wolf-pelt", chanceBps: 6_000, quantity: 3 },
        { ...potion, chanceBps: 3_000 },
      ],
    },
  ],
  boss: {
    monsterId: "ancient-tusk", allies: ["den-wolf", "den-wolf"],
    maxDurationMs: 120_000,
    gold: { min: 80, max: 134 },
    drops: [
      { kind: "stack", itemId: "ancient-tusk-fragment", chanceBps: 10_000, quantity: 2 },
      { kind: "stack", itemId: "boar-tusk", chanceBps: 10_000, quantity: 3 },
      { ...potion, chanceBps: 5_000 },
      { kind: "equipment", definitionId: "fang-amulet", chanceBps: 1_000 },
      { kind: "equipment", definitionId: "ancient-tusk-helm", chanceBps: 600 },
    ],
  },
});
