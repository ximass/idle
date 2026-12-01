import { BPS_SCALE, type CombatContent, type GameRules, type PvpTrioInput } from "@medieval-rpg/game-types";
import { calculateBasicAttackIntervalMs, calculateMitigationBps } from "./damage.js";
import { integer, requireValue } from "./numeric.js";

export interface RankedAttempts {
  readonly remaining: number;
  readonly nextAtMs: number | null;
}

interface AttemptRules {
  readonly maxAttempts: number;
  readonly attemptIntervalMs: number;
}

export function regenerateRankedAttempts(state: RankedAttempts, nowMs: number, rules: AttemptRules): RankedAttempts {
  const { maxAttempts, attemptIntervalMs } = rules;
  integer(nowMs, "nowMs");
  integer(maxAttempts, "maxAttempts", 1);
  integer(attemptIntervalMs, "attemptIntervalMs", 1);
  integer(state.remaining, "remaining", 0, maxAttempts);
  const next = state.nextAtMs;
  requireValue((next === null) === (state.remaining === maxAttempts), "nextAtMs", "incompatível com o saldo");
  if (next === null || integer(next, "nextAtMs") > nowMs) return state;
  const count = Math.min(maxAttempts - state.remaining, 1 + Math.floor((nowMs - next) / attemptIntervalMs));
  const remaining = state.remaining + count;
  return {
    remaining,
    nextAtMs: remaining === maxAttempts ? null : integer(next + count * attemptIntervalMs, "nextAtMs"),
  };
}

export function spendRankedAttempt(state: RankedAttempts, nowMs: number, rules: AttemptRules): RankedAttempts {
  const { remaining, nextAtMs } = regenerateRankedAttempts(state, nowMs, rules);
  requireValue(remaining > 0, "remaining", "sem tentativas disponíveis");
  return { remaining: remaining - 1, nextAtMs: nextAtMs ?? integer(nowMs + rules.attemptIntervalMs, "nextAtMs") };
}

/** Transferência Elo simétrica com arredondamento ao inteiro mais próximo e piso zero. */
export function rankedEloDelta(
  attacker: number, defender: number, outcome: "victory" | "defeat" | "draw",
  { eloK, eloScale }: { readonly eloK: number; readonly eloScale: number },
): number {
  integer(attacker, "attacker");
  integer(defender, "defender");
  integer(eloK, "eloK", 1);
  integer(eloScale, "eloScale", 1);
  requireValue(outcome === "victory" || outcome === "defeat" || outcome === "draw", "outcome", "desfecho inválido");
  if (attacker > defender) {
    const mirrored = rankedEloDelta(defender, attacker, outcome === "victory" ? "defeat" : outcome === "defeat" ? "victory" : "draw",
      { eloK, eloScale });
    return mirrored === 0 ? 0 : -mirrored;
  }
  const score = outcome === "victory" ? 1 : outcome === "defeat" ? 0 : 0.5;
  const expected = 1 / (1 + 10 ** ((defender - attacker) / eloScale));
  const delta = Math.round(eloK * Math.abs(score - expected));
  return score >= expected ? Math.min(delta, defender) : -Math.min(delta, attacker) || 0;
}

/** Estimativa de triagem. Combina DPS do ataque básico e vida efetiva contra dano físico e mágico. */
export function rankedTeamPower(
  snapshots: PvpTrioInput["attackers"], rules: GameRules, content: CombatContent,
): number {
  return snapshots.reduce((total, { build, secondaryStats: stats }) => {
    const weapon = content.weapons.find(({ id }) => id === build.weaponId);
    requireValue(weapon !== undefined, "weaponId", "arma ausente no conteúdo");
    const attack = weapon.basicDamageType === "physical" ? stats.physicalAttack : stats.magicAttack;
    const interval = calculateBasicAttackIntervalMs(weapon.baseAttackIntervalMs, stats.attackSpeedBonusBps, rules.minBasicAttackIntervalMs);
    const dps = (weapon.baseDamage + attack) * 1_000 / interval;
    const damageTaken = 1 - (calculateMitigationBps(stats.physicalDefense, rules) +
      calculateMitigationBps(stats.magicDefense, rules)) / (2 * BPS_SCALE);
    return total + Math.sqrt(Math.max(1, dps) * stats.maxHp / Math.max(0.01, damageTaken));
  }, 0);
}

export function powersWithinRankedRange(a: number, b: number, maxRatioBps: number): boolean {
  return Math.max(a, b) * BPS_SCALE <= Math.min(a, b) * maxRatioBps;
}
