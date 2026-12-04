import type {
  ProfessionContent,
  ProfessionExperienceCurve,
  ProfessionId,
} from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";

const maxCoefficients = 4;

function validateCurve(curve: ProfessionExperienceCurve): readonly bigint[] {
  requireValue(curve.kind === "polynomial", "experienceCurve.kind", "curva desconhecida");
  requireValue(
    Array.isArray(curve.coefficients) &&
      curve.coefficients.length >= 1 &&
      curve.coefficients.length <= maxCoefficients,
    "experienceCurve.coefficients",
    `esperados de 1 a ${maxCoefficients} coeficientes`,
  );
  const coefficients = curve.coefficients.map((value, index) =>
    BigInt(integer(value, `experienceCurve.coefficients[${index}]`, 0)),
  );
  requireValue(
    coefficients.slice(1).some((value) => value > 0n),
    "experienceCurve.coefficients",
    "esperado ao menos um termo de grau 1 ou maior",
  );
  return coefficients;
}

/** `Σ_{l=1..n} l^power`, exato em BigInt para potências de 0 a 3. */
function powerSum(power: number, n: bigint): bigint {
  switch (power) {
    case 0:
      return n;
    case 1:
      return (n * (n + 1n)) / 2n;
    case 2:
      return (n * (n + 1n) * (2n * n + 1n)) / 6n;
    default: {
      const triangular = (n * (n + 1n)) / 2n;
      return triangular * triangular;
    }
  }
}

/** Valida a curva de XP profissional recebida do conteúdo. */
export function validateProfessionExperienceCurve(curve: ProfessionExperienceCurve): void {
  validateCurve(curve);
}

/** XP necessária para passar do nível `level` ao seguinte. */
export function professionExperienceToNextLevel(level: number, curve: ProfessionExperienceCurve): bigint {
  const coefficients = validateCurve(curve);
  const value = BigInt(integer(level, "level", 1));
  let total = 0n;
  let power = 1n;
  for (const coefficient of coefficients) {
    total += coefficient * power;
    power *= value;
  }
  return total;
}

/** XP acumulada mínima do nível `level`; o nível 1 começa em zero. */
export function professionExperienceForLevel(level: number, curve: ProfessionExperienceCurve): bigint {
  const coefficients = validateCurve(curve);
  const completedLevels = BigInt(integer(level, "level", 1)) - 1n;
  let total = 0n;
  for (const [power, coefficient] of coefficients.entries()) {
    total += coefficient * powerSum(power, completedLevels);
  }
  return total;
}

/** Maior nível cuja XP acumulada mínima não excede `experience`. Não há nível máximo de design. */
export function professionLevelForExperience(experience: bigint, curve: ProfessionExperienceCurve): number {
  requireValue(typeof experience === "bigint" && experience >= 0n, "experience", "esperado BigInt não negativo");
  validateCurve(curve);
  let low = 1;
  let high = 2;
  while (professionExperienceForLevel(high, curve) <= experience) {
    low = high;
    high *= 2;
    integer(high, "level");
  }
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (professionExperienceForLevel(middle, curve) <= experience) low = middle;
    else high = middle;
  }
  return low;
}

export interface ProfessionProgress {
  readonly level: number;
  /** XP acumulada dentro do nível atual. */
  readonly experienceIntoLevel: bigint;
  /** XP total do nível atual ao próximo. */
  readonly experienceToNextLevel: bigint;
}

/** Posição da XP total dentro da curva: nível, XP no nível e XP necessária para o próximo. */
export function professionProgress(experience: bigint, curve: ProfessionExperienceCurve): ProfessionProgress {
  const level = professionLevelForExperience(experience, curve);
  return {
    level,
    experienceIntoLevel: experience - professionExperienceForLevel(level, curve),
    experienceToNextLevel: professionExperienceToNextLevel(level, curve),
  };
}

/** IDs das receitas conhecidas pela conta desde o início (D-307). */
export function starterRecipeIds(content: ProfessionContent): readonly string[] {
  return content.recipes.filter((recipe) => recipe.starter === true).map(({ id }) => id);
}

/**
 * Receitas da profissão desbloqueadas ao passar de `previousLevel` (exclusivo) a `currentLevel` (inclusivo),
 * na ordem do catálogo. Com `previousLevel` zero, devolve todas as liberadas até `currentLevel`, o que permite
 * gravar o desbloqueio de forma idempotente quando outro personagem já havia chegado ao nível. A conta aprende
 * a receita quando qualquer personagem atinge o nível (D-307).
 */
export function unlockedRecipeIds(
  content: ProfessionContent,
  professionId: ProfessionId,
  previousLevel: number,
  currentLevel: number,
): readonly string[] {
  integer(previousLevel, "previousLevel", 0);
  integer(currentLevel, "currentLevel", previousLevel);
  return content.recipes
    .filter(
      ({ professionId: id, unlockLevel }) =>
        id === professionId && unlockLevel !== undefined && unlockLevel > previousLevel && unlockLevel <= currentLevel,
    )
    .map(({ id }) => id);
}
