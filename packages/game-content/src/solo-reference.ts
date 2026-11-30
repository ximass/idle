import {
  type ActionSkillDefinition,
  type ClassId,
  type CombatContent,
  type EffectDefinition,
  type GameRules,
  MAX_SKILL_RANK,
  type PveActivityRules,
  type SkillLoadout,
  type WeaponProfile,
} from "@medieval-rpg/game-types";
import { classGrowthPerLevel } from "./class-growth.js";
import { freezeFixture } from "./experimental.js";
import {
  mvpExpeditionActivityRules,
  mvpExpeditionContent,
  mvpExpeditionRules,
} from "./mvp-expedition.js";
import { mvpSkillCatalog } from "./mvp-skills.js";

const weapons = {
  archer: {
    id: "training-bow",
    basicDamageType: "physical",
    baseDamage: 5,
    baseAttackIntervalMs: 1_900,
  },
  rogue: {
    id: "training-dagger",
    basicDamageType: "physical",
    baseDamage: 4,
    baseAttackIntervalMs: 1_550,
  },
  paladin: {
    id: "initiate-mace",
    basicDamageType: "physical",
    baseDamage: 6,
    baseAttackIntervalMs: 2_050,
  },
} as const satisfies Record<string, WeaponProfile>;

function always(skillId: string): SkillLoadout["actions"][number] {
  return { skillId, condition: { kind: "always" } };
}

function belowHp(skillId: string, thresholdBps: number): SkillLoadout["actions"][number] {
  return { skillId, condition: { kind: "self-hp-below", thresholdBps } };
}

/** Builds experimentais da M3.02. Cada configuração cabe nos três pontos do nível 4. */
export const soloReferenceBuilds = freezeFixture({
  warrior: {
    weaponId: "training-sword",
    actions: [always("guard-break"), always("brutal-strike"), always("whirlwind")],
    passives: [],
  },
  archer: {
    weaponId: weapons.archer.id,
    actions: [always("precise-shot"), always("piercing-arrow"), always("double-shot")],
    passives: [],
  },
  mage: {
    weaponId: "apprentice-staff",
    actions: [belowHp("arcane-barrier", 7_000), always("fireball"), always("ice-lance")],
    passives: [],
  },
  rogue: {
    weaponId: weapons.rogue.id,
    actions: [belowHp("smoke-bomb", 7_500), always("poisoned-blade"), always("sneak-attack")],
    passives: [],
  },
  cleric: {
    weaponId: "acolyte-mace",
    actions: [belowHp("heal", 4_500), always("holy-judgment"), always("divine-flame")],
    passives: [],
  },
  paladin: {
    weaponId: weapons.paladin.id,
    actions: [belowHp("holy-shield", 7_000), always("righteous-strike"), always("divine-hammer")],
    passives: [],
  },
} as const satisfies Record<ClassId, SkillLoadout & { readonly weaponId: string }>);

function active(
  id: string,
  setup: {
    target: ActionSkillDefinition["target"];
    mana: number;
    cooldownMs: number;
    weaponId?: string;
  },
  effects: (rank: number) => readonly EffectDefinition[],
): ActionSkillDefinition {
  const identity = mvpSkillCatalog.skills.find(
    (skill) => skill.id === id && skill.kind === "active",
  );
  if (identity === undefined) throw new RangeError(`Ativa fora do catálogo MVP: ${id}.`);
  return {
    id,
    kind: "active",
    owner: identity.owner,
    target: setup.target,
    requiredLevel: 1,
    ...(setup.weaponId === undefined ? {} : { allowedWeaponIds: [setup.weaponId] }),
    ranks: Array.from({ length: MAX_SKILL_RANK }, (_, index) => ({
      manaCost: { flat: setup.mana, maxMpCostBps: 0 },
      cooldownMs: setup.cooldownMs,
      castTimeMs: 0,
      effects: effects(index + 1),
    })),
  };
}

// Tempos, atributos, magnitudes e requisitos de arma são parâmetros da Alpha.
const additionalSkills = [
  active("whirlwind", { target: "all-enemies", mana: 7, cooldownMs: 7_000 }, (rank) => [
    { kind: "damage", damageType: "physical", flatDamage: 2 * rank, powerMultiplierBps: 10_000 },
  ]),
  active(
    "precise-shot",
    { target: "enemy", mana: 5, cooldownMs: 5_000, weaponId: weapons.archer.id },
    (rank) => [
      {
        kind: "damage",
        damageType: "physical",
        flatDamage: 2 * rank,
        powerMultiplierBps: 10_500,
        bypassEvasionBps: 4_000 + 500 * rank,
      },
    ],
  ),
  active(
    "piercing-arrow",
    { target: "enemy", mana: 6, cooldownMs: 6_000, weaponId: weapons.archer.id },
    (rank) => [
      {
        kind: "damage",
        damageType: "physical",
        flatDamage: 2 * rank,
        powerMultiplierBps: 11_000,
        defensePenetrationBps: 2_500 + 500 * rank,
      },
    ],
  ),
  active(
    "double-shot",
    { target: "enemy", mana: 7, cooldownMs: 7_000, weaponId: weapons.archer.id },
    (rank) => {
      const hit = {
        kind: "damage",
        damageType: "physical",
        flatDamage: rank,
        powerMultiplierBps: 6_500,
      } as const;
      return [hit, hit];
    },
  ),
  active(
    "sneak-attack",
    { target: "rear-enemy", mana: 6, cooldownMs: 6_000, weaponId: weapons.rogue.id },
    (rank) => [
      { kind: "damage", damageType: "physical", flatDamage: 3 * rank, powerMultiplierBps: 13_000 },
    ],
  ),
  active(
    "poisoned-blade",
    { target: "enemy", mana: 5, cooldownMs: 3_600, weaponId: weapons.rogue.id },
    (rank) => [
      {
        kind: "periodic",
        tickEveryMs: 1_000,
        durationMs: 8_100,
        maxStacks: 2,
        effect: {
          kind: "damage",
          damageType: "physical",
          flatDamage: 2 + rank,
          powerMultiplierBps: 2_000,
        },
      },
    ],
  ),
  active("smoke-bomb", { target: "self", mana: 5, cooldownMs: 8_000 }, (rank) => [
    {
      kind: "modifier",
      modifier: { kind: "flat", stat: "evasionChanceBps", amount: 1_000 + 200 * rank },
      polarity: "beneficial",
      durationMs: 3_000,
    },
  ]),
  active("holy-shield", { target: "lowest-hp-ally", mana: 6, cooldownMs: 8_000 }, (rank) => [
    { kind: "barrier", amount: 18 + 5 * rank, durationMs: 4_000 },
  ]),
  active("righteous-strike", { target: "enemy", mana: 5, cooldownMs: 5_000 }, (rank) => [
    { kind: "damage", damageType: "physical", flatDamage: 2 * rank, powerMultiplierBps: 12_000 },
  ]),
  active("divine-hammer", { target: "enemy", mana: 8, cooldownMs: 7_000 }, (rank) => [
    { kind: "damage", damageType: "magic", flatDamage: 3 * rank, powerMultiplierBps: 11_000 },
    { kind: "control", control: "stun", durationMs: 700 + 100 * rank },
  ]),
];

const contentVersion = "0.1.0-experimental.7";

export const soloReferenceActivityRules = freezeFixture<PveActivityRules>({
  ...mvpExpeditionActivityRules,
  version: "pve-activity-0.1.0-experimental.4",
});

export const soloReferenceRules = freezeFixture<GameRules>({
  ...mvpExpeditionRules,
  versions: {
    ...mvpExpeditionRules.versions,
    engineVersion: "0.1.0-experimental.5",
    contentVersion,
  },
});

export const soloReferenceContent = freezeFixture<CombatContent>({
  ...mvpExpeditionContent,
  contentVersion,
  characters: [
    ...mvpExpeditionContent.characters,
    {
      id: "archer",
      baseStats: { strength: 11, intelligence: 6, vitality: 8, agility: 12, spirit: 7 },
      growthPerLevel: classGrowthPerLevel.archer,
      specializations: ["marksmanship", "speed", "traps"],
    },
    {
      id: "rogue",
      baseStats: { strength: 10, intelligence: 6, vitality: 7, agility: 14, spirit: 7 },
      growthPerLevel: classGrowthPerLevel.rogue,
      specializations: ["assassination", "poisons", "evasion"],
    },
    {
      id: "paladin",
      baseStats: { strength: 10, intelligence: 8, vitality: 12, agility: 6, spirit: 8 },
      growthPerLevel: classGrowthPerLevel.paladin,
      specializations: ["protection", "justice", "purification"],
    },
  ],
  weapons: [...mvpExpeditionContent.weapons, ...Object.values(weapons)],
  skills: [...mvpExpeditionContent.skills, ...additionalSkills],
});
