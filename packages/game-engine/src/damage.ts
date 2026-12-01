import {
  BPS_SCALE,
  type Bps,
  type EffectDefinition,
  type GameRules,
  type SecondaryStats,
} from "@medieval-rpg/game-types";
import {
  bpsScale,
  ceilQuotient,
  chance,
  integer,
  requireValue,
  safeNumber,
  saturatingBps,
  validateResidue,
  validateSaturation,
} from "./numeric.js";
import { rankedArenaEngineVersion } from "./combat-versions.js";

// Quatro fatores em BPS. O dano é truncado depois de aplicar todos.
export const DAMAGE_RESIDUE_SCALE = bpsScale ** 4n;
export const ADJUSTED_DAMAGE_RESIDUE_SCALE = DAMAGE_RESIDUE_SCALE * bpsScale ** 2n;

export function damageResidueScale(rules: GameRules, adjusted: boolean): bigint {
  const scale = adjusted ? ADJUSTED_DAMAGE_RESIDUE_SCALE : DAMAGE_RESIDUE_SCALE;
  return rules.damageDealtBps === undefined ? scale : scale * bpsScale;
}

export type DamagePower = Omit<Extract<EffectDefinition, { readonly kind: "damage" }>, "kind">;

export interface DamageRolls {
  readonly hit: Bps;
  readonly critical: Bps;
  readonly block: Bps;
}

export interface DamageResult {
  readonly amount: number;
  readonly residue: bigint;
  readonly hit: boolean;
  readonly critical: boolean;
  readonly blocked: boolean;
  readonly mitigationBps: Bps;
}

export function validateDamageRules(rules: GameRules): void {
  if (rules.damageDealtBps !== undefined) {
    requireValue(rules.versions.engineVersion === rankedArenaEngineVersion, "rules.damageDealtBps", "versão incompatível");
    integer(rules.damageDealtBps, "rules.damageDealtBps", 1, BPS_SCALE);
  }
  chance(rules.hit.baseChanceBps, "rules.hit.baseChanceBps");
  chance(rules.hit.minChanceBps, "rules.hit.minChanceBps");
  chance(rules.hit.maxChanceBps, "rules.hit.maxChanceBps");
  requireValue(rules.hit.minChanceBps <= rules.hit.maxChanceBps, "rules.hit", "limites invertidos");
  chance(rules.critical.baseChanceBps, "rules.critical.baseChanceBps");
  chance(rules.critical.maxChanceBps, "rules.critical.maxChanceBps");
  requireValue(
    rules.critical.baseChanceBps <= rules.critical.maxChanceBps,
    "rules.critical",
    "chance base acima do limite",
  );
  integer(rules.critical.damageMultiplierBps, "rules.critical.damageMultiplierBps", BPS_SCALE);
  chance(rules.block.maxChanceBps, "rules.block.maxChanceBps");
  integer(rules.block.reductionBps, "rules.block.reductionBps", 0, BPS_SCALE - 1);
  validateSaturation(rules.mitigation, "mitigation", BPS_SCALE);
}

export function calculateBasicAttackIntervalMs(
  baseIntervalMs: number,
  attackSpeedBonusBps: Bps,
  minIntervalMs: number,
): number {
  integer(baseIntervalMs, "baseIntervalMs", 1);
  integer(attackSpeedBonusBps, "attackSpeedBonusBps");
  integer(minIntervalMs, "minIntervalMs", 1);
  const interval = ceilQuotient(
    BigInt(baseIntervalMs) * bpsScale,
    bpsScale + BigInt(attackSpeedBonusBps),
  );
  return Math.max(minIntervalMs, safeNumber(interval, "basicAttackIntervalMs"));
}

export function calculateMitigationBps(defense: number, rules: GameRules): Bps {
  integer(defense, "defense");
  validateSaturation(rules.mitigation, "mitigation", BPS_SCALE);
  return safeNumber(saturatingBps(defense, rules.mitigation, "floor"), "mitigationBps");
}

/** Usa atributos efetivos e rolls externos de 0 a 9.999. A mutação de HP cabe ao executor. */
export function resolveDamage(
  power: DamagePower,
  attacker: Pick<SecondaryStats, "physicalAttack" | "magicAttack" | "criticalChanceBps">,
  defender: Pick<
    SecondaryStats,
    "physicalDefense" | "magicDefense" | "evasionChanceBps" | "blockChanceBps"
  >,
  rolls: DamageRolls,
  rules: GameRules,
  residue = 0n,
  adjustment?: { readonly bonusBps: Bps; readonly reductionBps: Bps },
): DamageResult {
  const { damageType, flatDamage, powerMultiplierBps, bypassEvasionBps, defensePenetrationBps } = power;
  integer(flatDamage, "flatDamage");
  integer(powerMultiplierBps, "powerMultiplierBps");
  if (damageType !== "true" || rules.damageDealtBps !== undefined) validateDamageRules(rules);
  const scale = damageResidueScale(rules, adjustment !== undefined);
  validateResidue(residue, scale, "damageResidue");
  const factor = adjustment === undefined ? 1n :
    (bpsScale + BigInt(integer(adjustment.bonusBps, "damageBonusBps"))) *
    (bpsScale - BigInt(chance(adjustment.reductionBps, "damageReductionBps")));
  const damageFactor = BigInt(rules.damageDealtBps ?? 1);

  // Política experimental. Dano verdadeiro usa o valor fixo e acerta sem crítico ou bloqueio.
  if (damageType === "true") {
    const total = BigInt(flatDamage) * DAMAGE_RESIDUE_SCALE * factor * damageFactor + residue;
    return {
      amount: safeNumber(total / scale, "damage"),
      residue: total % scale,
      hit: true,
      critical: false,
      blocked: false,
      mitigationBps: 0,
    };
  }
  requireValue(damageType === "physical" || damageType === "magic", "damageType", "tipo inválido");
  integer(rolls.hit, "rolls.hit", 0, BPS_SCALE - 1);
  integer(rolls.critical, "rolls.critical", 0, BPS_SCALE - 1);
  integer(rolls.block, "rolls.block", 0, BPS_SCALE - 1);
  const evasion = chance(defender.evasionChanceBps, "evasionChanceBps");
  const effectiveEvasion = bypassEvasionBps === undefined ? evasion
    : Math.floor(evasion * (BPS_SCALE - chance(bypassEvasionBps, "bypassEvasionBps")) / BPS_SCALE);
  const hitChance = Math.max(
    rules.hit.minChanceBps,
    Math.min(rules.hit.maxChanceBps, rules.hit.baseChanceBps - effectiveEvasion),
  );
  if (rolls.hit >= hitChance) {
    return { amount: 0, residue, hit: false, critical: false, blocked: false, mitigationBps: 0 };
  }

  const physical = damageType === "physical";
  const attack = integer(physical ? attacker.physicalAttack : attacker.magicAttack, "attack");
  const defense = integer(physical ? defender.physicalDefense : defender.magicDefense, "defense");
  const effectiveDefense = defensePenetrationBps === undefined ? defense : safeNumber(
    (BigInt(defense) * BigInt(BPS_SCALE - chance(defensePenetrationBps, "defensePenetrationBps"))) / bpsScale,
    "effectiveDefense",
  );
  const criticalChance = chance(attacker.criticalChanceBps, "criticalChanceBps");
  const critical = rolls.critical < Math.min(criticalChance, rules.critical.maxChanceBps);
  const blocked =
    physical &&
    rolls.block <
      Math.min(chance(defender.blockChanceBps, "blockChanceBps"), rules.block.maxChanceBps);
  const criticalFactor = critical ? BigInt(rules.critical.damageMultiplierBps) : bpsScale;
  const blockFactor = blocked ? bpsScale - BigInt(rules.block.reductionBps) : bpsScale;
  const mitigation = saturatingBps(effectiveDefense, rules.mitigation, "floor");
  const base = BigInt(flatDamage) * bpsScale + BigInt(attack) * BigInt(powerMultiplierBps);
  const total = base * criticalFactor * (bpsScale - mitigation) * blockFactor * factor * damageFactor + residue;

  return {
    amount: safeNumber(total / scale, "damage"),
    residue: total % scale,
    hit: true,
    critical,
    blocked,
    mitigationBps: safeNumber(mitigation, "mitigationBps"),
  };
}
