import {
  type ActionSkillDefinition,
  type ActionSkillRankDefinition,
  type CombatContent,
  type GameRules,
  MAX_SKILL_RANK,
  type SkillDefinition,
} from "@medieval-rpg/game-types";
import { experimentalBalancedContent, experimentalBalancedRules } from "./experimental-balance.js";
import { freezeFixture } from "./experimental.js";
import { mvpSkillCatalog } from "./mvp-skills.js";

const contentVersion = "0.1.0-experimental.5";

type ActiveDefinition = Omit<ActionSkillDefinition, "id" | "owner" | "kind">;

function enemyActive(
  mana: number,
  cooldownMs: number,
  effectsAtRank: (rank: number) => ActionSkillRankDefinition["effects"],
): ActiveDefinition {
  return {
    requiredLevel: 1,
    target: "enemy",
    ranks: Array.from({ length: MAX_SKILL_RANK }, (_, index) => ({
      manaCost: { flat: mana, maxMpCostBps: 0 },
      cooldownMs,
      castTimeMs: 0,
      effects: effectsAtRank(index + 1),
    })),
  };
}

// Nível mínimo, custos, durações e magnitudes servem à calibração da Alpha.
const newActives: Readonly<Record<string, ActiveDefinition>> = {
  "brutal-strike": enemyActive(6, 5_000, (rank) => [
    { kind: "damage", damageType: "physical", flatDamage: 2 * rank, powerMultiplierBps: 12_000 },
  ]),
  "guard-break": enemyActive(5, 7_000, (rank) => [
    {
      kind: "modifier",
      modifier: { kind: "flat", stat: "physicalDefense", amount: -3 * rank },
      polarity: "harmful",
      durationMs: 4_000,
    },
  ]),
  "ice-lance": enemyActive(6, 6_000, (rank) => [
    { kind: "damage", damageType: "magic", flatDamage: 2 * rank, powerMultiplierBps: 9_000 },
    {
      kind: "modifier",
      modifier: { kind: "flat", stat: "attackSpeedBonusBps", amount: -300 * rank },
      polarity: "harmful",
      durationMs: 3_000,
    },
  ]),
  "holy-judgment": enemyActive(5, 4_500, (rank) => [
    { kind: "damage", damageType: "magic", flatDamage: 2 * rank, powerMultiplierBps: 11_000 },
  ]),
  "divine-flame": enemyActive(6, 7_000, (rank) => [
    {
      kind: "periodic",
      durationMs: 3_100,
      tickEveryMs: 1_000,
      effect: {
        kind: "damage",
        damageType: "magic",
        flatDamage: rank + 2,
        powerMultiplierBps: 2_500,
      },
    },
  ]),
};

const classSkills = mvpSkillCatalog.skills.flatMap<SkillDefinition>(({ id, kind, owner }) => {
  const active = newActives[id];
  if (kind === "active" && active !== undefined) return [{ id, kind, owner, ...active }];

  const existing = experimentalBalancedContent.skills.find(
    (skill) =>
      skill.id === id &&
      skill.kind === kind &&
      skill.owner.kind === "class" &&
      skill.owner.classId === owner.classId &&
      skill.owner.specializationId === owner.specializationId,
  );
  return existing === undefined ? [] : [existing];
});

export const experimentalMvpSkillRules = freezeFixture<GameRules>({
  ...experimentalBalancedRules,
  versions: { ...experimentalBalancedRules.versions, contentVersion },
});

export const experimentalMvpSkillContent = freezeFixture<CombatContent>({
  ...experimentalBalancedContent,
  contentVersion,
  skills: [
    ...classSkills,
    ...experimentalBalancedContent.skills.filter(({ owner }) => owner.kind === "monster"),
  ],
});
