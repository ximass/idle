import {
  BPS_SCALE,
  type CombatContent,
  type DirectEffect,
  type GameRules,
} from "@medieval-rpg/game-types";
import { experimentalSkillContent, experimentalSkillRules } from "./experimental-skills.js";
import { freezeFixture } from "./experimental.js";

const contentVersion = "0.1.0-experimental.3";
const clericHealingPowerAtLevelOne = 34;
const healingScalingBps = 2_000;

function balanceHeal(effect: Extract<DirectEffect, { kind: "heal" }>) {
  const powerMultiplierBps = Math.round(
    (effect.powerMultiplierBps * healingScalingBps) / BPS_SCALE,
  );
  // A parcela fixa aproxima a cura do Clérigo de nível 1 ao reduzir o escalonamento.
  const flatAdjustment = Math.round(
    (clericHealingPowerAtLevelOne * (effect.powerMultiplierBps - powerMultiplierBps)) / BPS_SCALE,
  );
  return { ...effect, flatHealing: effect.flatHealing + flatAdjustment, powerMultiplierBps };
}

export const experimentalBalancedRules = freezeFixture<GameRules>({
  ...experimentalSkillRules,
  versions: { ...experimentalSkillRules.versions, contentVersion },
  attributes: {
    ...experimentalSkillRules.attributes,
    maxHp: { base: 172, perPoint: 3 },
  },
});

export const experimentalBalancedContent = freezeFixture<CombatContent>({
  ...experimentalSkillContent,
  contentVersion,
  skills: experimentalSkillContent.skills.map((skill) => {
    if (skill.kind !== "active" || (skill.id !== "heal" && skill.id !== "renewal")) return skill;
    const maxMpCostBps = skill.id === "heal" ? 3_900 : 2_200;
    return {
      ...skill,
      ranks: skill.ranks.map((rank) => ({
        ...rank,
        manaCost: { ...rank.manaCost, maxMpCostBps },
        effects: rank.effects.map((effect) => {
          if (effect.kind === "heal") return balanceHeal(effect);
          if (effect.kind === "periodic" && effect.effect.kind === "heal") {
            return { ...effect, effect: balanceHeal(effect.effect) };
          }
          return effect;
        }),
      })),
    };
  }),
});
