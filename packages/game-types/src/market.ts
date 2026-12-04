/**
 * Regras versionadas do marketplace a preço fixo (D-321 a D-323). A taxa vale para anúncios novos: cada anúncio
 * guarda a `feeBps` e a versão das regras com que foi criado. Os valores são experimentais até a M4.07.
 */
export interface MarketRules {
  readonly version: string;
  /** Taxa paga pelo vendedor, em BPS do valor vendido (10.000 = 100%). */
  readonly feeBps: number;
  /** Durações de anúncio permitidas, em milissegundos inteiros, em ordem crescente. */
  readonly listingDurationsMs: readonly number[];
  /** Menor preço por unidade, em ouro inteiro. */
  readonly minUnitPriceGold: bigint;
}

/** Entrada da cotação de uma compra, total ou parcial, em um anúncio a preço fixo. */
export interface MarketPurchaseInput {
  /** Preço por unidade do anúncio, em ouro. */
  readonly unitPriceGold: bigint;
  /** Quantidade comprada agora (pelo menos 1). */
  readonly quantity: bigint;
  /** Quantidade já vendida do anúncio em compras anteriores. */
  readonly soldQuantity: bigint;
  /** Quantidade total anunciada; `soldQuantity + quantity` não pode ultrapassá-la. */
  readonly listedQuantity: bigint;
  /** Taxa fixada no anúncio na criação, em BPS. */
  readonly feeBps: number;
}

/**
 * Cotação de uma compra. O comprador paga `totalGold`; o vendedor recebe `netGold`; `feeGold` sai da economia.
 * Sempre `totalGold = feeGold + netGold`. A taxa é arredondada sobre o total acumulado do anúncio (D-321).
 */
export interface MarketPurchaseQuote {
  readonly quantity: bigint;
  readonly totalGold: bigint;
  readonly feeGold: bigint;
  readonly netGold: bigint;
  /** Ouro acumulado vendido no anúncio antes e depois desta compra. */
  readonly cumulativeGoldBefore: bigint;
  readonly cumulativeGoldAfter: bigint;
}
