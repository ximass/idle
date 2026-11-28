import {
  BPS_SCALE,
  type CharacterDefinition,
  type GameRules,
  type LinearStatFormula,
  type PrimaryStats,
  primaryStatNames,
  type SecondaryStatFormulas,
  type SecondaryStats,
  secondaryStatNames,
  type StatModifier,
  type StatName,
} from "@medieval-rpg/game-types";
import {
  bpsScale,
  chance,
  integer,
  requireValue,
  safeNumber,
  saturatingBps,
  validateSaturation,
} from "./numeric.js";

const statNames: readonly string[] = [...primaryStatNames, ...secondaryStatNames];
const linearStats = [
  "maxHp",
  "maxMp",
  "physicalAttack",
  "magicAttack",
  "physicalDefense",
  "magicDefense",
  "healingPower",
] as const;

export interface CharacterProgression {
  readonly definition: Pick<CharacterDefinition, "baseStats" | "growthPerLevel">;
  readonly level: number;
  readonly allocated: PrimaryStats;
}

export interface CharacterModifiers {
  readonly permanent?: readonly StatModifier[];
  readonly temporary?: readonly StatModifier[];
}

export function validatePrimaryStats(stats: PrimaryStats, field: string): void {
  for (const key of primaryStatNames) {
    integer(stats[key], `${field}.${key}`);
  }
}

function sumPrimaryStats(stats: PrimaryStats): bigint {
  return primaryStatNames.reduce((total, key) => total + BigInt(stats[key]), 0n);
}

export function validateGrowthPerLevel(growth: PrimaryStats, field: string): void {
  validatePrimaryStats(growth, field);
  requireValue(sumPrimaryStats(growth) === 5n, field, "esperados cinco pontos por nível");
}

export function validateStatModifier(modifier: StatModifier, field: string): void {
  requireValue(statNames.includes(modifier.stat), field, "atributo desconhecido");
  if (modifier.kind === "flat") {
    integer(modifier.amount, `${field}.amount`, Number.MIN_SAFE_INTEGER);
  } else {
    requireValue(modifier.kind === "relative", field, "modificador inválido");
    integer(modifier.bonusBps, `${field}.bonusBps`, -BPS_SCALE);
  }
}

function earnedLevels(level: number): bigint {
  return BigInt(integer(level, "level", 1)) - 1n;
}

export function earnedFreeAttributePoints(level: number): bigint {
  return earnedLevels(level) * 2n;
}

export function calculatePrimaryStats({
  definition,
  level,
  allocated,
}: CharacterProgression): PrimaryStats {
  const levels = earnedLevels(level);
  validatePrimaryStats(definition.baseStats, "baseStats");
  validateGrowthPerLevel(definition.growthPerLevel, "growthPerLevel");
  validatePrimaryStats(allocated, "allocated");
  requireValue(
    sumPrimaryStats(allocated) <= earnedFreeAttributePoints(level),
    "allocated",
    "pontos livres excedidos",
  );

  const result = { ...definition.baseStats };
  for (const key of primaryStatNames) {
    const value =
      BigInt(definition.baseStats[key]) +
      levels * BigInt(definition.growthPerLevel[key]) +
      BigInt(allocated[key]);
    result[key] = safeNumber(value, key);
  }
  return result;
}

export function validateAttributeFormulas(formulas: SecondaryStatFormulas): void {
  for (const key of linearStats) {
    integer(formulas[key].base, `attributes.${key}.base`);
    integer(formulas[key].perPoint, `attributes.${key}.perPoint`);
  }
  validateSaturation(formulas.attackSpeed, "attributes.attackSpeed");
  validateSaturation(formulas.evasion, "attributes.evasion", BPS_SCALE);
  integer(formulas.manaRegen.baseBpsPerSecond, "attributes.manaRegen.baseBpsPerSecond");
  validateSaturation(formulas.manaRegen.spiritBonus, "attributes.manaRegen.spiritBonus");
}

function applyModifiers(base: bigint, key: StatName, modifiers: readonly StatModifier[]): bigint {
  let flat = 0n;
  let multiplier = bpsScale;
  for (const modifier of modifiers) {
    if (modifier.stat === key) {
      if (modifier.kind === "flat") {
        flat += BigInt(modifier.amount);
      } else {
        multiplier += BigInt(modifier.bonusBps);
      }
    }
  }
  const subtotal = base + flat;
  return subtotal <= 0n || multiplier <= 0n ? 0n : (subtotal * multiplier) / bpsScale;
}

function applyModifierGroups(
  base: bigint,
  key: StatName,
  permanent: readonly StatModifier[],
  temporary: readonly StatModifier[],
): bigint {
  return applyModifiers(applyModifiers(base, key, permanent), key, temporary);
}

function linear(stat: number, formula: LinearStatFormula): bigint {
  return BigInt(formula.base) + BigInt(stat) * BigInt(formula.perPoint);
}

function deriveSecondaryStats(
  primary: PrimaryStats,
  rules: GameRules,
  permanent: readonly StatModifier[],
  temporary: readonly StatModifier[],
): SecondaryStats {
  const formulas = rules.attributes;
  validateAttributeFormulas(formulas);
  chance(rules.critical.baseChanceBps, "rules.critical.baseChanceBps");
  chance(rules.critical.maxChanceBps, "rules.critical.maxChanceBps");
  chance(rules.block.maxChanceBps, "rules.block.maxChanceBps");

  function effective(key: keyof SecondaryStats, base: bigint, min = 0n, max?: bigint): number {
    const value = applyModifierGroups(base, key, permanent, temporary);
    if (max !== undefined && value > max) {
      return safeNumber(max, key);
    }
    return safeNumber(value < min ? min : value, key);
  }

  return {
    maxHp: effective("maxHp", linear(primary.vitality, formulas.maxHp), 1n),
    maxMp: effective("maxMp", linear(primary.intelligence, formulas.maxMp), 1n),
    physicalAttack: effective("physicalAttack", linear(primary.strength, formulas.physicalAttack)),
    magicAttack: effective("magicAttack", linear(primary.intelligence, formulas.magicAttack)),
    physicalDefense: effective(
      "physicalDefense",
      linear(primary.vitality, formulas.physicalDefense),
    ),
    magicDefense: effective("magicDefense", linear(primary.spirit, formulas.magicDefense)),
    attackSpeedBonusBps: effective(
      "attackSpeedBonusBps",
      saturatingBps(primary.agility, formulas.attackSpeed, "nearest"),
    ),
    evasionChanceBps: effective(
      "evasionChanceBps",
      saturatingBps(primary.agility, formulas.evasion, "nearest"),
      0n,
      bpsScale,
    ),
    healingPower: effective("healingPower", linear(primary.spirit, formulas.healingPower)),
    manaRegenBpsPerSecond: effective(
      "manaRegenBpsPerSecond",
      BigInt(formulas.manaRegen.baseBpsPerSecond) +
        saturatingBps(primary.spirit, formulas.manaRegen.spiritBonus, "nearest"),
    ),
    criticalChanceBps: effective(
      "criticalChanceBps",
      BigInt(rules.critical.baseChanceBps),
      0n,
      BigInt(rules.critical.maxChanceBps),
    ),
    blockChanceBps: effective("blockChanceBps", 0n, 0n, BigInt(rules.block.maxChanceBps)),
  };
}

export function calculateSecondaryStats(primary: PrimaryStats, rules: GameRules): SecondaryStats {
  validatePrimaryStats(primary, "primaryStats");
  return deriveSecondaryStats(primary, rules, [], []);
}

/** Aplica apenas o delta das fórmulas aos secundários que já incluem equipamento. */
export function applySnapshotModifiers(
  basePrimary: PrimaryStats,
  baseStats: SecondaryStats,
  rules: GameRules,
  permanent: readonly StatModifier[],
  temporary: readonly StatModifier[],
): SecondaryStats {
  if (permanent.length === 0 && temporary.length === 0) return baseStats;
  const primary = { ...basePrimary };
  let primaryChanged = false;
  for (const key of primaryStatNames) {
    const effective = safeNumber(
      applyModifierGroups(BigInt(primary[key]), key, permanent, temporary),
      key,
    );
    if (effective !== primary[key]) primaryChanged = true;
    primary[key] = effective;
  }
  const before = primaryChanged ? calculateSecondaryStats(basePrimary, rules) : undefined;
  const after = primaryChanged ? calculateSecondaryStats(primary, rules) : undefined;
  const stats = { ...baseStats };
  for (const key of secondaryStatNames) {
    const delta =
      before !== undefined && after !== undefined ? BigInt(after[key]) - BigInt(before[key]) : 0n;
    const value = applyModifierGroups(BigInt(baseStats[key]) + delta, key, permanent, temporary);
    if (key === "maxHp" && value === 0n) stats[key] = 1;
    else if (key.endsWith("ChanceBps") && value > bpsScale) stats[key] = BPS_SCALE;
    else stats[key] = safeNumber(value, key);
  }
  return stats;
}

/**
 * Recalcula a partir de bases e alocação. Atributos já efetivos de snapshots
 * entram diretamente no combate, sem passar novamente pelos modificadores.
 */
export function calculateCharacterStats(
  progression: CharacterProgression,
  rules: GameRules,
  { permanent = [], temporary = [] }: CharacterModifiers = {},
): { readonly primaryStats: PrimaryStats; readonly secondaryStats: SecondaryStats } {
  const primaryStats = { ...calculatePrimaryStats(progression) };
  for (const modifier of [...permanent, ...temporary]) {
    validateStatModifier(modifier, "modifiers");
  }

  for (const key of primaryStatNames) {
    primaryStats[key] = safeNumber(
      applyModifierGroups(BigInt(primaryStats[key]), key, permanent, temporary),
      key,
    );
  }
  return {
    primaryStats,
    secondaryStats: deriveSecondaryStats(primaryStats, rules, permanent, temporary),
  };
}
