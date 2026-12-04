import {
  BPS_SCALE,
  ENHANCEMENT_MAX_LEVEL,
  type EnhancementAttempt,
  type EnhancementItemCatalog,
  type EnhancementQuote,
  type EnhancementRules,
  type EnhancementState,
} from "@medieval-rpg/game-types";
import { equipmentTierIndex, validateEquipmentTiers } from "./equipment-tier.js";
import { integer, requireValue } from "./numeric.js";
import { maxProfessionQuantity, professionIdentifier } from "./validate-profession-content.js";

/** O item já está em +10: nenhuma tentativa é cotada nem resolvida. */
export class EnhancementMaxLevelError extends RangeError {}

/** Maior multiplicador de patamar aceito; limita o ouro e o pó por tentativa a valores seguros. */
const maxTierMultiplier = 1_000;
/** Maior pó por tentativa antes do multiplicador de patamar. */
const maxStepDust = 1_000_000;

/** Bônus de aprimoramento em BPS para somar ao da raridade (D-314): `nível × bonusBpsPerLevel`. */
export function enhancementBonusBps(rules: Pick<EnhancementRules, "bonusBpsPerLevel">, level: number): number {
  integer(level, "level", 0, ENHANCEMENT_MAX_LEVEL);
  return level * rules.bonusBpsPerLevel;
}

/**
 * Valida o estado persistido na instância. Nível 0 não tem pó investido; cada sucesso gasta ao menos uma unidade de pó,
 * então o pó investido não é menor que o nível.
 */
export function validateEnhancementState(state: EnhancementState, field = "state"): void {
  requireValue(typeof state === "object" && state !== null, field, "esperado objeto");
  integer(state.level, `${field}.level`, 0, ENHANCEMENT_MAX_LEVEL);
  requireValue(
    typeof state.investedDust === "bigint" && state.investedDust >= 0n && state.investedDust <= maxProfessionQuantity,
    `${field}.investedDust`,
    "esperado BigInt entre 0 e o limite de armazenamento",
  );
  requireValue(state.level > 0 || state.investedDust === 0n, `${field}.investedDust`, "item sem aprimoramento não tem pó investido");
  requireValue(state.investedDust >= BigInt(state.level), `${field}.investedDust`, "pó investido menor que o nível");
}

/**
 * Valida as regras de aprimoramento contra o catálogo de inventário que elas declaram. Exige uma etapa por nível-alvo
 * (de 1 a +10), chances de 1 a 10.000 BPS que não crescem com o nível-alvo, ouro (de pelo menos 1) e pó que não
 * diminuem com o nível-alvo nem com o patamar, pó positivo e o item de pó presente no catálogo.
 */
export function validateEnhancementRules(rules: EnhancementRules, catalog: EnhancementItemCatalog): void {
  professionIdentifier(rules.version, "version");
  requireValue(rules.inventoryVersion === catalog.version, "inventoryVersion", "catálogo de inventário incompatível");
  requireValue(
    catalog.stackIds.includes(professionIdentifier(rules.dustItemId, "dustItemId")),
    "dustItemId",
    "item fora do catálogo de inventário",
  );
  integer(rules.bonusBpsPerLevel, "bonusBpsPerLevel", 1, BPS_SCALE);

  validateEquipmentTiers(rules.tiers, "tiers");
  let previousMultiplier = 1;
  for (const [index, tier] of rules.tiers.entries()) {
    const multiplier = integer(tier.costMultiplier, `tiers[${index}].costMultiplier`, 1, maxTierMultiplier);
    requireValue(multiplier >= previousMultiplier, `tiers[${index}].costMultiplier`, "o custo não pode diminuir com o patamar");
    previousMultiplier = multiplier;
  }

  requireValue(
    Array.isArray(rules.steps) && rules.steps.length === ENHANCEMENT_MAX_LEVEL,
    "steps",
    `esperadas ${ENHANCEMENT_MAX_LEVEL} etapas, uma por nível-alvo`,
  );
  let previousChance = BPS_SCALE;
  // O ouro da tentativa é sempre positivo: um débito zero não deixaria movimento no histórico da carteira.
  let previousGold = 1n;
  let previousDust = 1;
  for (const [index, step] of rules.steps.entries()) {
    const field = `steps[${index}]`;
    requireValue(step.targetLevel === index + 1, `${field}.targetLevel`, `esperado o nível-alvo ${index + 1}`);
    const successBps = integer(step.successBps, `${field}.successBps`, 1, BPS_SCALE);
    requireValue(successBps <= previousChance, `${field}.successBps`, "a chance não pode crescer com o nível-alvo");
    previousChance = successBps;
    requireValue(
      typeof step.goldCost === "bigint" && step.goldCost >= previousGold
        && step.goldCost * BigInt(maxTierMultiplier) <= maxProfessionQuantity,
      `${field}.goldCost`,
      "esperado BigInt de pelo menos 1 que não diminui com o nível-alvo e cabe no limite com o maior multiplicador",
    );
    previousGold = step.goldCost;
    const dustCost = integer(step.dustCost, `${field}.dustCost`, previousDust, maxStepDust);
    previousDust = dustCost;
  }
}

/**
 * Cotação da próxima tentativa de uma instância no nível `currentLevel`: mira `currentLevel + 1`, com a chance da etapa
 * e o ouro e o pó da etapa multiplicados pelo patamar do item (nível mínimo da definição). Recusa o item em +10 com
 * `EnhancementMaxLevelError`. Não altera as regras.
 */
export function quoteEnhancement(rules: EnhancementRules, itemMinimumLevel: number, currentLevel: number): EnhancementQuote {
  integer(currentLevel, "currentLevel", 0, ENHANCEMENT_MAX_LEVEL);
  if (currentLevel >= ENHANCEMENT_MAX_LEVEL) {
    throw new EnhancementMaxLevelError(`currentLevel: o item já está no nível máximo de aprimoramento (+${ENHANCEMENT_MAX_LEVEL})`);
  }
  const tierIndex = equipmentTierIndex(rules.tiers, itemMinimumLevel);
  const tier = rules.tiers[tierIndex];
  const step = rules.steps[currentLevel];
  requireValue(tier !== undefined && step?.targetLevel === currentLevel + 1, "rules", "etapa de aprimoramento ausente");
  const multiplier = BigInt(tier.costMultiplier);
  return {
    currentLevel,
    targetLevel: step.targetLevel,
    tierIndex,
    successBps: step.successBps,
    goldCost: step.goldCost * multiplier,
    dustCost: BigInt(step.dustCost) * multiplier,
  };
}

/**
 * Resolve uma tentativa com o roll externo (0 a 9.999): sucesso quando `roll < chance`. Devolve o estado novo sem alterar
 * o recebido. O sucesso sobe um nível e soma o pó da tentativa ao pó investido; a falha mantém nível e pó investido
 * (D-313 e D-315). O ouro e o pó da cotação são consumidos nos dois resultados, pelo chamador.
 */
export function resolveEnhancementAttempt(
  rules: EnhancementRules,
  itemMinimumLevel: number,
  state: EnhancementState,
  roll: number,
): EnhancementAttempt {
  validateEnhancementState(state);
  integer(roll, "roll", 0, BPS_SCALE - 1);
  const quote = quoteEnhancement(rules, itemMinimumLevel, state.level);
  const success = roll < quote.successBps;
  return {
    roll,
    success,
    quote,
    state: success
      ? { level: state.level + 1, investedDust: state.investedDust + quote.dustCost }
      : { level: state.level, investedDust: state.investedDust },
  };
}
