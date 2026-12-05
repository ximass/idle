import type {
  ActionSkillDefinition,
  CombatContent,
  EffectDefinition,
  GameRules,
  MonsterDefinition,
  PrimaryStats,
  SecondaryStats,
  WeaponProfile,
} from "@medieval-rpg/game-types";
import { classGearContent, classGearRules } from "./class-gear.js";
import { freezeFixture } from "./experimental.js";

// Monstros do Bosque de Eldoria (D-333 a D-336, `docs/conteudo/m406-catalogo.md`, seções 2.2 a 2.4).
// Atributos, armas naturais e habilidades são experimentais e seguem para calibração pelo simulador (M4.06.h, M4.07).
const contentVersion = "0.1.0-experimental.13";

/** Armas naturais: perfis sem família, como `boar-tusk`. */
const naturalWeapons: readonly WeaponProfile[] = [
  { id: "bear-claw", basicDamageType: "physical", baseDamage: 8, baseAttackIntervalMs: 2_400 },
  { id: "spider-fang", basicDamageType: "physical", baseDamage: 5, baseAttackIntervalMs: 1_500 },
  { id: "bandit-blade", basicDamageType: "physical", baseDamage: 8, baseAttackIntervalMs: 1_800 },
  { id: "wisp-spark", basicDamageType: "magic", baseDamage: 8, baseAttackIntervalMs: 1_900 },
  { id: "rusted-greatblade", basicDamageType: "physical", baseDamage: 12, baseAttackIntervalMs: 2_600 },
  { id: "weaver-fang", basicDamageType: "physical", baseDamage: 6, baseAttackIntervalMs: 1_700 },
  { id: "captain-sabre", basicDamageType: "physical", baseDamage: 10, baseAttackIntervalMs: 2_000 },
  { id: "banshee-touch", basicDamageType: "magic", baseDamage: 10, baseAttackIntervalMs: 2_100 },
  { id: "oak-slam", basicDamageType: "physical", baseDamage: 16, baseAttackIntervalMs: 2_800 },
];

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

/** Arredonda `value × percent / 100` ao inteiro mais próximo (metades para cima), sem ponto flutuante. */
function percentOf(value: number, percent: number): number {
  return Math.floor((value * percent * 2 + 100) / 200);
}

/** Os coeficientes do catálogo valem para o rank 1 (os monstros usam rank 1); os demais ranks crescem pela mesma regra de `mvp-dungeon.ts`. */
const weaverWeb = monsterSkill("weaver-web", "enemy", 10_000, 500, (rank) => [
  { kind: "modifier", durationMs: 6_000, polarity: "harmful", modifier: { kind: "flat", stat: "attackSpeedBonusBps", amount: -3_000 } },
  { kind: "periodic", tickEveryMs: 1_000, durationMs: 5_100,
    effect: { kind: "damage", damageType: "physical", tag: "poison", flatDamage: percentOf(3 + rank, 55), powerMultiplierBps: 1_375 } },
]);

const captainRally = monsterSkill("captain-rally", "self", 14_000, 500, (rank) => [
  { kind: "barrier", durationMs: 10_000, amount: 30 + 5 * rank },
  { kind: "modifier", durationMs: 8_000, polarity: "beneficial", modifier: { kind: "relative", stat: "physicalAttack", bonusBps: 1_500 } },
]);

const bansheeWail = monsterSkill("banshee-wail", "enemy", 11_000, 1_500, (rank) => [
  { kind: "damage", damageType: "magic", flatDamage: percentOf(8 + 2 * rank, 55), powerMultiplierBps: 4_950 },
  { kind: "dispel", polarity: "beneficial", maxEffects: 1 },
]);

const guardianRootLash = monsterSkill("guardian-root-lash", "enemy", 9_000, 1_200, (rank) => [
  { kind: "damage", damageType: "physical", flatDamage: percentOf(10 + 2 * rank, 55), powerMultiplierBps: 4_950 },
  { kind: "control", control: "stun", durationMs: 1_200 },
]);

const guardianThornRain = monsterSkill("guardian-thorn-rain", "all-enemies", 13_000, 1_500, (rank) => [
  { kind: "periodic", tickEveryMs: 1_000, durationMs: 4_100,
    effect: { kind: "damage", damageType: "physical", flatDamage: percentOf(6 + rank, 55), powerMultiplierBps: 1_925 } },
]);

const guardianAncientSap = monsterSkill("guardian-ancient-sap", "self", 20_000, 1_500, (rank) => [
  { kind: "heal", flatHealing: 70 + 10 * rank, powerMultiplierBps: 5_000 },
  { kind: "barrier", durationMs: 8_000, amount: 60 + 5 * rank },
]);

function stats(values: Partial<SecondaryStats> & Pick<SecondaryStats, "maxHp">): SecondaryStats {
  return {
    maxMp: 0, physicalAttack: 0, magicAttack: 0, physicalDefense: 0, magicDefense: 0, attackSpeedBonusBps: 0,
    evasionChanceBps: 0, healingPower: 0, manaRegenBpsPerSecond: 0, criticalChanceBps: 500, blockChanceBps: 0, ...values,
  };
}

/** Ordem: força, inteligência, vitalidade, agilidade, espírito (exibição; o motor lê os secundários). */
function primary(strength: number, intelligence: number, vitality: number, agility: number, spirit: number): PrimaryStats {
  return { strength, intelligence, vitality, agility, spirit };
}

const always = { kind: "always" } as const;

export const worldMonsters: readonly MonsterDefinition[] = freezeFixture<MonsterDefinition[]>([
  {
    id: "forest-bear", level: 10, primaryStats: primary(22, 0, 24, 6, 2),
    secondaryStats: stats({ maxHp: 440, physicalAttack: 15, physicalDefense: 34, magicDefense: 12, blockChanceBps: 300 }),
    build: { weaponId: "bear-claw", actions: [], passives: [] },
  },
  {
    id: "giant-spider", level: 12, primaryStats: primary(16, 0, 14, 22, 2),
    secondaryStats: stats({
      maxHp: 320, physicalAttack: 15, physicalDefense: 18, magicDefense: 14, attackSpeedBonusBps: 1_500,
      evasionChanceBps: 400, criticalChanceBps: 800,
    }),
    build: { weaponId: "spider-fang", actions: [], passives: [] },
  },
  {
    id: "bandit-lurker", level: 14, primaryStats: primary(24, 0, 20, 20, 4),
    secondaryStats: stats({
      maxHp: 480, physicalAttack: 17, physicalDefense: 30, magicDefense: 20, attackSpeedBonusBps: 500,
      evasionChanceBps: 600, criticalChanceBps: 1_000,
    }),
    build: { weaponId: "bandit-blade", actions: [], passives: [] },
  },
  {
    id: "wandering-wisp", level: 16, primaryStats: primary(0, 30, 14, 18, 18),
    secondaryStats: stats({ maxHp: 420, magicAttack: 22, physicalDefense: 16, magicDefense: 44, evasionChanceBps: 800 }),
    build: { weaponId: "wisp-spark", actions: [], passives: [] },
  },
  {
    id: "bone-warden", level: 18, primaryStats: primary(34, 0, 36, 6, 4),
    secondaryStats: stats({ maxHp: 700, physicalAttack: 18, physicalDefense: 58, magicDefense: 20, blockChanceBps: 500 }),
    build: { weaponId: "rusted-greatblade", actions: [], passives: [] },
  },
  {
    id: "veiled-weaver", level: 13, primaryStats: primary(18, 0, 24, 26, 4),
    secondaryStats: stats({
      maxHp: 630, physicalAttack: 14, physicalDefense: 26, magicDefense: 18, attackSpeedBonusBps: 1_000, evasionChanceBps: 300,
    }),
    build: { weaponId: "weaver-fang", actions: [{ skillId: weaverWeb.id, rank: 1, condition: always }], passives: [] },
  },
  {
    id: "outlaw-captain", level: 16, primaryStats: primary(30, 0, 30, 22, 6),
    secondaryStats: stats({
      maxHp: 815, physicalAttack: 17, physicalDefense: 40, magicDefense: 28, criticalChanceBps: 1_200, blockChanceBps: 800,
    }),
    build: { weaponId: "captain-sabre", actions: [{ skillId: captainRally.id, rank: 1, condition: always }], passives: [] },
  },
  {
    id: "grieving-banshee", level: 19, primaryStats: primary(0, 38, 22, 24, 26),
    secondaryStats: stats({ maxHp: 685, magicAttack: 22, physicalDefense: 20, magicDefense: 56, evasionChanceBps: 1_000 }),
    build: { weaponId: "banshee-touch", actions: [{ skillId: bansheeWail.id, rank: 1, condition: always }], passives: [] },
  },
  {
    id: "hollow-oak-guardian", level: 20, primaryStats: primary(44, 0, 56, 8, 10),
    secondaryStats: stats({
      maxHp: 2_340, physicalAttack: 24, physicalDefense: 62, magicDefense: 50, blockChanceBps: 500, healingPower: 40,
    }),
    build: {
      weaponId: "oak-slam",
      // Ordem de prioridade (D-124, sem fases): Seiva abaixo de 50% de HP, Chicote e Chuva.
      actions: [
        { skillId: guardianAncientSap.id, rank: 1, condition: { kind: "self-hp-below", thresholdBps: 5_000 } },
        { skillId: guardianRootLash.id, rank: 1, condition: always },
        { skillId: guardianThornRain.id, rank: 1, condition: always },
      ],
      passives: [],
    },
  },
]);

/** Combate `0.1.0-experimental.13`: equipamentos de classe mais os 9 monstros do Bosque de Eldoria. */
export const worldContent = freezeFixture<CombatContent>({
  ...classGearContent,
  contentVersion,
  weapons: [...classGearContent.weapons, ...naturalWeapons],
  skills: [
    ...classGearContent.skills,
    weaverWeb, captainRally, bansheeWail, guardianRootLash, guardianThornRain, guardianAncientSap,
  ],
  monsters: [...classGearContent.monsters, ...worldMonsters],
});

export const worldRules = freezeFixture<GameRules>({
  ...classGearRules,
  versions: { ...classGearRules.versions, contentVersion },
});
