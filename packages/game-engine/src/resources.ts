import {
  type ActionSkillRankDefinition,
  BPS_SCALE,
  type CombatResources,
  type SecondaryStats,
} from "@medieval-rpg/game-types";
import { bpsScale, ceilQuotient, integer, safeNumber, validateResidue } from "./numeric.js";

export const MANA_REGEN_RESIDUE_SCALE = bpsScale * 1_000n;

/** Política experimental de máximos. Preserva HP e MP atuais até os novos limites. */
export function reconcileCombatResources(
  resources: CombatResources,
  maxima: Pick<SecondaryStats, "maxHp" | "maxMp">,
): CombatResources {
  integer(resources.hp, "hp");
  integer(resources.mp, "mp");
  integer(maxima.maxHp, "maxHp", 1);
  integer(maxima.maxMp, "maxMp");
  return { hp: Math.min(resources.hp, maxima.maxHp), mp: Math.min(resources.mp, maxima.maxMp) };
}

/** Custo indivisível em mana. Arredonda a parcela percentual para cima. */
export function calculateManaCost(
  cost: ActionSkillRankDefinition["manaCost"],
  maxMp: number,
): number {
  integer(cost.flat, "manaCost.flat");
  integer(cost.maxMpCostBps, "manaCost.maxMpCostBps", 0, BPS_SCALE);
  integer(maxMp, "maxMp");
  const variableCost = ceilQuotient(BigInt(maxMp) * BigInt(cost.maxMpCostBps), bpsScale);
  return safeNumber(BigInt(cost.flat) + variableCost, "manaCost");
}

export function regenerateMana(
  mp: number,
  stats: Pick<SecondaryStats, "maxMp" | "manaRegenBpsPerSecond">,
  elapsedMs: number,
  residue = 0n,
): { readonly mp: number; readonly residue: bigint } {
  integer(stats.maxMp, "maxMp");
  integer(stats.manaRegenBpsPerSecond, "manaRegenBpsPerSecond");
  integer(mp, "mp", 0, stats.maxMp);
  integer(elapsedMs, "elapsedMs");
  validateResidue(residue, MANA_REGEN_RESIDUE_SCALE, "manaRegenResidue");

  const total =
    BigInt(stats.maxMp) * BigInt(stats.manaRegenBpsPerSecond) * BigInt(elapsedMs) + residue;
  const restored = total / MANA_REGEN_RESIDUE_SCALE;
  const missing = stats.maxMp - mp;
  if (restored >= BigInt(missing)) {
    return { mp: stats.maxMp, residue: 0n };
  }
  return { mp: mp + safeNumber(restored, "restoredMp"), residue: total % MANA_REGEN_RESIDUE_SCALE };
}
