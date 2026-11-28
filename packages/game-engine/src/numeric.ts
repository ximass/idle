import { BPS_SCALE, type SaturatingBpsFormula } from "@medieval-rpg/game-types";

export const bpsScale = BigInt(BPS_SCALE);

export function requireValue(
  condition: boolean,
  field: string,
  message: string,
): asserts condition {
  if (!condition) {
    throw new RangeError(`${field}: ${message}`);
  }
}

export function integer(
  value: unknown,
  field: string,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
): number {
  requireValue(
    typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max,
    field,
    `esperado inteiro entre ${min} e ${max}`,
  );
  return value;
}

export function chance(value: unknown, field: string): number {
  return integer(value, field, 0, BPS_SCALE);
}

export class NumericLimitError extends RangeError {}

export function safeNumber(value: bigint, field: string): number {
  if (value < BigInt(Number.MIN_SAFE_INTEGER) || value > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new NumericLimitError(`${field}: resultado fora da faixa de inteiros seguros`);
  }
  return Number(value);
}

export function validateSaturation(
  curve: SaturatingBpsFormula,
  field: string,
  maxBps = Number.MAX_SAFE_INTEGER,
): void {
  integer(curve.capBps, `${field}.capBps`, 0, maxBps);
  integer(curve.halfPoint, `${field}.halfPoint`, 1);
}

export function saturatingBps(
  value: number,
  curve: SaturatingBpsFormula,
  rounding: "nearest" | "floor",
): bigint {
  const amount = BigInt(value);
  const denominator = amount + BigInt(curve.halfPoint);
  const numerator = amount * BigInt(curve.capBps);
  return rounding === "nearest"
    ? (numerator + denominator / 2n) / denominator
    : numerator / denominator;
}

export function ceilQuotient(numerator: bigint, denominator: bigint): bigint {
  return (numerator + denominator - 1n) / denominator;
}

export function validateResidue(residue: bigint, scale: bigint, field: string): void {
  requireValue(
    typeof residue === "bigint" && residue >= 0n && residue < scale,
    field,
    "resíduo fora da escala",
  );
}
