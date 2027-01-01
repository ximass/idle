import {
  MAX_SKILL_RANK,
  type RankedSkill,
  type RankedSkillLoadout,
  type SkillDefinition,
  type SkillLoadout,
} from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";

export function availableSkillPoints(
  level: number,
  learned: readonly RankedSkill[],
  initialPoints: number,
): number {
  const gained = Math.floor(integer(level, "level", 1) / 5);
  const earned = integer(gained + integer(initialPoints, "initialPoints"), "skillPoints.earned");
  const spent = learned.reduce(
    (sum, { rank }) => sum + integer(rank, "rank", 1, MAX_SKILL_RANK),
    0,
  );
  return integer(earned - spent, "skillPoints.available");
}

/** Resolve um rank alvo sem reduzir o rank já conquistado, inclusive em uma repetição. */
export function rankForSkillTarget(
  level: number,
  learned: readonly RankedSkill[],
  initialPoints: number,
  skill: Pick<SkillDefinition, "id" | "requiredLevel">,
  targetRank: number,
): number {
  integer(targetRank, "targetRank", 1, MAX_SKILL_RANK);
  requireValue(level >= skill.requiredLevel, "skill", "nível insuficiente para a habilidade");
  const available = availableSkillPoints(level, learned, initialPoints);
  const currentRank = learned.find(({ skillId }) => skillId === skill.id)?.rank ?? 0;
  requireValue(
    targetRank - currentRank <= available,
    "skillPoints",
    "pontos de habilidade insuficientes",
  );
  return Math.max(targetRank, currentRank);
}

export function rankSkillLoadout(
  loadout: SkillLoadout,
  learned: readonly RankedSkill[],
): RankedSkillLoadout {
  const ranks = new Map(learned.map(({ skillId, rank }) => [skillId, rank]));
  function rankFor(skillId: string) {
    const rank = ranks.get(skillId);
    requireValue(rank !== undefined, `skills.${skillId}`, "habilidade ainda não aprendida");
    return integer(rank, `skills.${skillId}.rank`, 1, MAX_SKILL_RANK);
  }
  return {
    actions: loadout.actions.map(({ skillId, condition }) => ({
      skillId,
      rank: rankFor(skillId),
      condition: { ...condition },
    })),
    passives: loadout.passives.map((skillId) => ({ skillId, rank: rankFor(skillId) })),
  };
}
