import type {
  ActionSkillDefinition,
  CharacterSnapshot,
  CombatContent,
  EffectDefinition,
  GameRules,
  PassiveSkillDefinition,
  PveTrioInput,
} from "@medieval-rpg/game-types";
import {
  experimentalContent,
  experimentalPveSolo,
  experimentalRules,
  freezeFixture,
} from "./experimental.js";

const contentVersion = "0.1.0-experimental.2";
const ranks = [1, 2, 3, 4, 5];

type ActionParameters = Pick<ActionSkillDefinition, "id" | "owner" | "target" | "allowedWeaponIds">;

function active(
  parameters: ActionParameters,
  flat: number,
  cooldownMs: number,
  castTimeMs: number,
  effects: (rank: number) => readonly EffectDefinition[],
): ActionSkillDefinition {
  return {
    ...parameters,
    kind: "active",
    requiredLevel: 1,
    ranks: ranks.map((rank) => ({
      manaCost: { flat, maxMpCostBps: 0 },
      cooldownMs,
      castTimeMs,
      effects: effects(rank),
    })),
  };
}

// Custos, coeficientes, durações e escolhas de equipagem servem a estas fixtures.
const shieldBash = active(
  {
    id: "shield-bash",
    owner: { kind: "class", classId: "warrior", specializationId: "tactics" },
    target: "casting-enemy",
    allowedWeaponIds: ["training-sword"],
  },
  6,
  5_000,
  0,
  (rank) => [
    { kind: "damage", damageType: "physical", flatDamage: 2 * rank, powerMultiplierBps: 9_000 },
    { kind: "interrupt" },
  ],
);

const challenge = active(
  {
    id: "challenge",
    owner: { kind: "class", classId: "warrior", specializationId: "defense" },
    target: "enemy",
  },
  4,
  5_000,
  0,
  (rank) => [{ kind: "control", control: "taunt", durationMs: 2_000 + 250 * rank }],
);

const followThrough: PassiveSkillDefinition = {
  id: "follow-through",
  kind: "passive",
  owner: { kind: "class", classId: "warrior", specializationId: "offense" },
  requiredLevel: 1,
  ranks: ranks.map((rank) => ({
    rules: [
      {
        kind: "trigger",
        on: "basic-hit",
        target: "hit-target",
        cooldownMs: 3_000,
        effect: { kind: "damage", damageType: "true", flatDamage: rank + 2, powerMultiplierBps: 0 },
      },
    ],
  })),
};

const barrier = active(
  {
    id: "arcane-barrier",
    owner: { kind: "class", classId: "mage", specializationId: "arcane" },
    target: "self",
  },
  5,
  6_000,
  0,
  (rank) => [{ kind: "barrier", amount: 12 + 4 * rank, durationMs: 3_500 }],
);

const icePrison = active(
  {
    id: "ice-prison",
    owner: { kind: "class", classId: "mage", specializationId: "ice" },
    target: "enemy",
  },
  8,
  6_000,
  500,
  (rank) => [{ kind: "control", control: "stun", durationMs: 900 + rank * 100 }],
);

const cleanse = active(
  {
    id: "cleanse",
    owner: { kind: "class", classId: "cleric", specializationId: "blessings" },
    target: "afflicted-ally",
  },
  4,
  3_500,
  0,
  (rank) => [{ kind: "dispel", polarity: "harmful", maxEffects: rank }],
);

const blessing = active(
  {
    id: "blessing",
    owner: { kind: "class", classId: "cleric", specializationId: "blessings" },
    target: "lowest-hp-ally",
  },
  5,
  7_000,
  0,
  (rank) => [
    {
      kind: "modifier",
      modifier: { kind: "flat", stat: "physicalAttack", amount: 3 * rank },
      polarity: "beneficial",
      durationMs: 4_000,
    },
  ],
);

const renewal = active(
  {
    id: "renewal",
    owner: { kind: "class", classId: "cleric", specializationId: "healing" },
    target: "lowest-hp-ally",
  },
  7,
  5_000,
  0,
  (rank) => [
    {
      kind: "periodic",
      tickEveryMs: 1_000,
      durationMs: 3_100,
      effect: { kind: "heal", flatHealing: 2 * rank, powerMultiplierBps: 2_500 },
    },
  ],
);

const wolfRend = active(
  { id: "wolf-rend", owner: { kind: "monster" }, target: "enemy" },
  0,
  6_000,
  1_250,
  (rank) => [
    {
      kind: "periodic",
      tickEveryMs: 1_000,
      durationMs: 3_100,
      effect: {
        kind: "damage",
        damageType: "physical",
        flatDamage: rank + 3,
        powerMultiplierBps: 2_500,
      },
    },
  ],
);

export const experimentalSkillRules = freezeFixture<GameRules>({
  ...experimentalRules,
  versions: { engineVersion: "0.1.0-experimental.4", contentVersion, schemaVersion: 1 },
  skillCombat: { controlResistance: { stepBps: 2_500, maxBps: 10_000, resetAfterMs: 8_000 } },
});

const wolfAction = { skillId: wolfRend.id, rank: 1, condition: { kind: "always" } } as const;

export const experimentalSkillContent = freezeFixture<CombatContent>({
  ...experimentalContent,
  contentVersion,
  skills: [
    ...experimentalContent.skills.map((skill) =>
      skill.kind === "active" && skill.id === "fireball"
        ? {
            ...skill,
            ranks: skill.ranks.map((rank) => ({
              ...rank,
              effects: [
                ...rank.effects,
                {
                  kind: "periodic" as const,
                  durationMs: 3_100,
                  tickEveryMs: 1_000,
                  effect: {
                    kind: "damage" as const,
                    damageType: "magic" as const,
                    flatDamage: 2,
                    powerMultiplierBps: 2_000,
                  },
                },
              ],
            })),
          }
        : skill,
    ),
    shieldBash,
    challenge,
    followThrough,
    barrier,
    icePrison,
    cleanse,
    blessing,
    renewal,
    wolfRend,
  ],
  monsters: experimentalContent.monsters.map((monster) => ({
    ...monster,
    build: { ...monster.build, actions: [wolfAction] },
  })),
});

const [mage] = experimentalPveSolo.players;
const [wolf] = experimentalPveSolo.enemies;

function ally(
  classId: "warrior" | "cleric",
  id: string,
  position: CharacterSnapshot["position"],
  build: CharacterSnapshot["build"],
): CharacterSnapshot {
  const definition = experimentalSkillContent.characters.find(({ id }) => id === classId);
  if (definition === undefined) throw new Error("Classe ausente na fixture.");
  return {
    ...mage,
    id,
    classId,
    position,
    build,
    primaryStats: definition.baseStats,
    secondaryStats: {
      ...mage.secondaryStats,
      maxHp: classId === "warrior" ? 244 : 196,
      physicalAttack: classId === "warrior" ? 34 : 22,
    },
    resources: { hp: classId === "warrior" ? 150 : 180, mp: 100 },
  };
}

export const experimentalSkillPveTrio = freezeFixture<PveTrioInput>({
  ...experimentalPveSolo,
  mode: "pve-trio",
  versions: experimentalSkillRules.versions,
  seed: "experimental-skill-trio",
  players: [
    ally("warrior", "fixture-warrior", "front", {
      weaponId: "training-sword",
      actions: [
        { skillId: "shield-bash", rank: 1, condition: { kind: "always" } },
        { skillId: "challenge", rank: 1, condition: { kind: "always" } },
      ],
      passives: [
        { skillId: "iron-skin", rank: 1 },
        { skillId: "follow-through", rank: 1 },
      ],
    }),
    {
      ...mage,
      position: "middle",
      build: {
        ...mage.build,
        actions: [
          ...mage.build.actions,
          { skillId: "ice-prison", rank: 1, condition: { kind: "always" } },
          {
            skillId: "arcane-barrier",
            rank: 1,
            condition: { kind: "self-hp-below", thresholdBps: 8_000 },
          },
        ],
      },
    },
    ally("cleric", "fixture-cleric", "rear", {
      weaponId: "acolyte-mace",
      passives: [],
      actions: [
        { skillId: "cleanse", rank: 1, condition: { kind: "always" } },
        { skillId: "heal", rank: 1, condition: { kind: "ally-hp-below", thresholdBps: 8_000 } },
        { skillId: "blessing", rank: 1, condition: { kind: "always" } },
      ],
    }),
  ],
  enemies: [{ ...wolf, build: { ...wolf.build, actions: [wolfAction] } }],
});
