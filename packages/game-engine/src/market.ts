import {
  BPS_SCALE,
  type MarketPurchaseInput,
  type MarketPurchaseQuote,
  type MarketRules,
} from "@medieval-rpg/game-types";
import { bpsScale, ceilQuotient, integer, requireValue } from "./numeric.js";
import { maxProfessionQuantity, professionIdentifier } from "./validate-profession-content.js";

/** Maior valor de ouro e de quantidade aceito: o máximo de um bigint do PostgreSQL. */
export const maxMarketAmount = maxProfessionQuantity;

/** Um valor de ouro ou quantidade da cotação ultrapassa o limite de armazenamento (bigint do PostgreSQL). */
export class MarketLimitError extends RangeError {}

function bigintInRange(value: unknown, field: string, min: bigint): bigint {
  requireValue(
    typeof value === "bigint" && value >= min && value <= maxMarketAmount,
    field,
    `esperado BigInt entre ${min} e ${maxMarketAmount}`,
  );
  return value;
}

/**
 * Valida as regras do marketplace: versão, taxa inteira de 0 a 10.000 BPS, durações inteiras positivas, únicas e em
 * ordem crescente, e preço mínimo de pelo menos 1 de ouro dentro do limite de armazenamento.
 */
export function validateMarketRules(rules: MarketRules): void {
  requireValue(typeof rules === "object" && rules !== null, "rules", "esperado objeto");
  professionIdentifier(rules.version, "version");
  integer(rules.feeBps, "feeBps", 0, BPS_SCALE);
  requireValue(
    Array.isArray(rules.listingDurationsMs) && rules.listingDurationsMs.length > 0,
    "listingDurationsMs",
    "esperada lista não vazia",
  );
  let previous = 0;
  for (const [index, duration] of rules.listingDurationsMs.entries()) {
    const field = `listingDurationsMs[${index}]`;
    integer(duration, field, 1);
    requireValue(duration > previous, field, "as durações precisam ser únicas e crescentes");
    previous = duration;
  }
  bigintInRange(rules.minUnitPriceGold, "minUnitPriceGold", 1n);
}

/**
 * Cota uma compra, total ou parcial, de um anúncio a preço fixo. O total é `preço × quantidade`; a taxa é a diferença
 * entre `ceil(acumulado_depois × bps / 10.000)` e `ceil(acumulado_antes × bps / 10.000)`, com acumulado igual a
 * `vendido × preço`. Assim qualquer divisão de compras soma exatamente a taxa de comprar tudo de uma vez (D-321).
 *
 * Recusa com `RangeError` entradas inválidas (preço abaixo do mínimo das regras, quantidade menor que 1, quantidade
 * vendida negativa, compra acima da quantidade anunciada, taxa fora de 0 a 10.000 BPS) e com `MarketLimitError` o
 * acumulado, depois da compra, acima de 9.223.372.036.854.775.807. Não altera a entrada nem as regras.
 */
export function quoteMarketPurchase(rules: Pick<MarketRules, "minUnitPriceGold">, input: MarketPurchaseInput): MarketPurchaseQuote {
  requireValue(typeof input === "object" && input !== null, "input", "esperado objeto");
  const unitPrice = bigintInRange(input.unitPriceGold, "unitPriceGold", rules.minUnitPriceGold);
  const quantity = bigintInRange(input.quantity, "quantity", 1n);
  const soldQuantity = bigintInRange(input.soldQuantity, "soldQuantity", 0n);
  const listedQuantity = bigintInRange(input.listedQuantity, "listedQuantity", 1n);
  const feeBps = BigInt(integer(input.feeBps, "feeBps", 0, BPS_SCALE));
  requireValue(
    soldQuantity + quantity <= listedQuantity,
    "quantity",
    "a compra ultrapassa a quantidade restante do anúncio",
  );

  const cumulativeGoldAfter = (soldQuantity + quantity) * unitPrice;
  if (cumulativeGoldAfter > maxMarketAmount) {
    throw new MarketLimitError("quantity: o valor acumulado do anúncio ultrapassa o limite de armazenamento");
  }
  const cumulativeGoldBefore = soldQuantity * unitPrice;
  const totalGold = quantity * unitPrice;
  const feeGold =
    ceilQuotient(cumulativeGoldAfter * feeBps, bpsScale) - ceilQuotient(cumulativeGoldBefore * feeBps, bpsScale);
  return {
    quantity,
    totalGold,
    feeGold,
    netGold: totalGold - feeGold,
    cumulativeGoldBefore,
    cumulativeGoldAfter,
  };
}

/**
 * Instante de expiração do anúncio: `createdAtMs + durationMs`. A duração precisa ser uma das permitidas pelas regras
 * (D-323) e o resultado precisa ser inteiro seguro.
 */
export function calculateMarketListingExpiry(
  rules: Pick<MarketRules, "listingDurationsMs">,
  createdAtMs: number,
  durationMs: number,
): number {
  integer(createdAtMs, "createdAtMs", 0);
  integer(durationMs, "durationMs", 1);
  requireValue(rules.listingDurationsMs.includes(durationMs), "durationMs", "duração não permitida pelas regras do mercado");
  return integer(createdAtMs + durationMs, "expiresAtMs", 0);
}
