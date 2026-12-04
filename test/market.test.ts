import { describe, expect, test } from "vitest";
import { marketRules } from "../packages/game-content/src/index.js";
import {
  calculateMarketListingExpiry, createRandomState, MarketLimitError, maxMarketAmount, nextRandomInt, quoteMarketPurchase,
  validateMarketRules,
} from "../packages/game-engine/src/index.js";
import type { MarketPurchaseInput, MarketRules } from "../packages/game-types/src/index.js";

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

function mutate(change: (draft: Mutable<MarketRules>) => void): MarketRules {
  const draft = { ...marketRules, listingDurationsMs: [...marketRules.listingDurationsMs] } as Mutable<MarketRules>;
  change(draft);
  return draft;
}

function input(overrides: Partial<MarketPurchaseInput> = {}): MarketPurchaseInput {
  return { unitPriceGold: 7n, quantity: 3n, soldQuantity: 0n, listedQuantity: 10n, feeBps: 500, ...overrides };
}

const quote = (overrides: Partial<MarketPurchaseInput> = {}) => quoteMarketPurchase(marketRules, input(overrides));
const dayMs = 86_400_000;
const bigintMax = 9_223_372_036_854_775_807n;

describe("conteúdo e validação das regras do mercado", () => {
  test("as regras de produção são válidas e seguem D-321 a D-323", () => {
    expect(() => validateMarketRules(marketRules)).not.toThrow();
    expect(marketRules.version).toBe("market-0.1.0-experimental.1");
    expect(marketRules.feeBps).toBe(500);
    expect(marketRules.listingDurationsMs).toEqual([dayMs, 3 * dayMs, 7 * dayMs]);
    expect(marketRules.minUnitPriceGold).toBe(1n);
    expect(Object.isFrozen(marketRules)).toBe(true);
    expect(Object.isFrozen(marketRules.listingDurationsMs)).toBe(true);
  });

  test("aceita taxa 0 e 10.000 BPS", () => {
    expect(() => validateMarketRules(mutate((draft) => { draft.feeBps = 0; }))).not.toThrow();
    expect(() => validateMarketRules(mutate((draft) => { draft.feeBps = 10_000; }))).not.toThrow();
  });

  test.each([-1, 10_001, 5.5, Number.NaN, Number.POSITIVE_INFINITY])("recusa feeBps %s", (feeBps) => {
    expect(() => validateMarketRules(mutate((draft) => { draft.feeBps = feeBps; }))).toThrow(RangeError);
  });

  test.each<[string, number[]]>([
    ["lista vazia", []],
    ["duração duplicada", [dayMs, dayMs]],
    ["duração zero", [0, dayMs]],
    ["duração negativa", [-dayMs]],
    ["duração fracionária", [1.5]],
    ["duração fora da faixa segura", [Number.MAX_SAFE_INTEGER + 1]],
    ["fora de ordem", [3 * dayMs, dayMs]],
    ["NaN", [Number.NaN]],
  ])("recusa durações inválidas: %s", (_name, durations) => {
    expect(() => validateMarketRules(mutate((draft) => { draft.listingDurationsMs = durations; }))).toThrow(RangeError);
  });

  test.each([0n, -1n, bigintMax + 1n])("recusa preço mínimo %s", (price) => {
    expect(() => validateMarketRules(mutate((draft) => { draft.minUnitPriceGold = price; }))).toThrow(RangeError);
  });

  test("recusa preço mínimo que não é BigInt e versão inválida", () => {
    expect(() => validateMarketRules(mutate((draft) => { (draft as { minUnitPriceGold: unknown }).minUnitPriceGold = 1; }))).toThrow(RangeError);
    expect(() => validateMarketRules(mutate((draft) => { draft.version = ""; }))).toThrow(RangeError);
  });
});

describe("cotação de compra", () => {
  test("valores conhecidos: compra inteira de 10 a 7 de ouro com 5%", () => {
    // 70 de ouro × 5% = 3,5, arredondado para cima: taxa 4, líquido 66.
    expect(quote({ quantity: 10n })).toEqual({
      quantity: 10n, totalGold: 70n, feeGold: 4n, netGold: 66n, cumulativeGoldBefore: 0n, cumulativeGoldAfter: 70n,
    });
  });

  test("arredonda a taxa para cima sobre o acumulado", () => {
    // 3 × 7 = 21; 21 × 500 / 10.000 = 1,05 -> 2.
    expect(quote()).toMatchObject({ totalGold: 21n, feeGold: 2n, netGold: 19n });
    // Acumulado exato: 20 × 5% = 1 sem resíduo.
    expect(quote({ unitPriceGold: 20n, quantity: 1n })).toMatchObject({ totalGold: 20n, feeGold: 1n, netGold: 19n });
    // Preço 1 e uma unidade: 0,05 -> 1; o vendedor nunca paga menos que 1 quando a taxa é positiva.
    expect(quote({ unitPriceGold: 1n, quantity: 1n })).toMatchObject({ totalGold: 1n, feeGold: 1n, netGold: 0n });
  });

  test("a taxa de uma parcela usa o acumulado anterior", () => {
    // Compra 1: 7 -> ceil(0,35) = 1. Compra 2: acumulado 14 -> ceil(0,7) = 1, parcela 0. Compra 3: 21 -> 2, parcela 1.
    expect(quote({ quantity: 1n }).feeGold).toBe(1n);
    expect(quote({ quantity: 1n, soldQuantity: 1n }).feeGold).toBe(0n);
    expect(quote({ quantity: 1n, soldQuantity: 2n }).feeGold).toBe(1n);
    expect(quote({ quantity: 1n, soldQuantity: 1n })).toMatchObject({
      totalGold: 7n, feeGold: 0n, netGold: 7n, cumulativeGoldBefore: 7n, cumulativeGoldAfter: 14n,
    });
  });

  test("taxa 0 BPS não cobra e 10.000 BPS cobra tudo", () => {
    expect(quote({ feeBps: 0 })).toMatchObject({ totalGold: 21n, feeGold: 0n, netGold: 21n });
    expect(quote({ feeBps: 10_000 })).toMatchObject({ totalGold: 21n, feeGold: 21n, netGold: 0n });
    expect(quote({ feeBps: 10_000, quantity: 2n, soldQuantity: 5n })).toMatchObject({ feeGold: 14n, netGold: 0n });
  });

  test("usa a taxa congelada do anúncio, não a das regras atuais", () => {
    const changedRules = mutate((draft) => { draft.feeBps = 1_000; });
    expect(quoteMarketPurchase(changedRules, input({ feeBps: 500, quantity: 10n }))).toMatchObject({ feeGold: 4n });
  });

  test("valores grandes mantêm precisão", () => {
    const result = quote({ unitPriceGold: 1_000_000_000_007n, quantity: 9_000n, soldQuantity: 1n, listedQuantity: 9_001n });
    expect(result.totalGold).toBe(9_000_000_000_063_000n);
    expect(result.cumulativeGoldAfter).toBe(9_001n * 1_000_000_000_007n);
    expect(result.feeGold + result.netGold).toBe(result.totalGold);
  });

  test("net + fee = total para combinações variadas", () => {
    for (const feeBps of [0, 1, 37, 500, 999, 5_000, 9_999, 10_000]) {
      for (const unitPriceGold of [1n, 2n, 3n, 7n, 99n, 1_000_003n]) {
        for (const soldQuantity of [0n, 1n, 4n, 13n]) {
          for (const quantity of [1n, 2n, 5n, 17n]) {
            const result = quote({ feeBps, unitPriceGold, soldQuantity, quantity, listedQuantity: 100n });
            expect(result.netGold + result.feeGold).toBe(result.totalGold);
            expect(result.totalGold).toBe(unitPriceGold * quantity);
            expect(result.feeGold).toBeGreaterThanOrEqual(0n);
            expect(result.netGold).toBeGreaterThanOrEqual(0n);
            expect(result.feeGold).toBeLessThanOrEqual(result.totalGold);
          }
        }
      }
    }
  });
});

describe("partição de compras", () => {
  /** Divide `listed` em partes de 1 a `maxPart` unidades de forma determinística pelo PRNG do projeto. */
  function partition(seed: string, listed: bigint, maxPart: number): bigint[] {
    let state = createRandomState(seed, "market");
    const parts: bigint[] = [];
    let remaining = listed;
    while (remaining > 0n) {
      const draw = nextRandomInt(state, maxPart);
      state = draw.state;
      const part = BigInt(draw.value + 1) > remaining ? remaining : BigInt(draw.value + 1);
      parts.push(part);
      remaining -= part;
    }
    return parts;
  }

  test("a soma das taxas parciais é a taxa da compra inteira, em 600 partições", () => {
    const feeChoices = [0, 1, 37, 250, 500, 777, 5_000, 9_999, 10_000];
    const priceChoices = [1n, 3n, 7n, 19n, 101n, 12_345n, 999_999_937n];
    let cases = 0;
    for (let index = 0; index < 600; index += 1) {
      const feeBps = feeChoices[index % feeChoices.length] ?? 500;
      const unitPriceGold = priceChoices[index % priceChoices.length] ?? 1n;
      const listedQuantity = BigInt(1 + (index * 7) % 60);
      const whole = quote({ feeBps, unitPriceGold, quantity: listedQuantity, listedQuantity });

      let sold = 0n;
      let fees = 0n;
      let totals = 0n;
      let nets = 0n;
      for (const part of partition(`partition-${index}`, listedQuantity, 1 + (index % 9))) {
        const piece = quote({ feeBps, unitPriceGold, quantity: part, soldQuantity: sold, listedQuantity });
        expect(piece.netGold + piece.feeGold).toBe(piece.totalGold);
        expect(piece.cumulativeGoldBefore).toBe(sold * unitPriceGold);
        sold += part;
        expect(piece.cumulativeGoldAfter).toBe(sold * unitPriceGold);
        fees += piece.feeGold;
        totals += piece.totalGold;
        nets += piece.netGold;
      }
      expect(sold).toBe(listedQuantity);
      expect(fees).toBe(whole.feeGold);
      expect(totals).toBe(whole.totalGold);
      expect(nets).toBe(whole.netGold);
      cases += 1;
    }
    expect(cases).toBe(600);
  });

  test("a compra unidade a unidade soma a taxa da compra inteira", () => {
    for (const unitPriceGold of [1n, 3n, 7n, 33n]) {
      for (const feeBps of [1, 500, 1_234, 9_999]) {
        const listedQuantity = 200n;
        let fees = 0n;
        for (let sold = 0n; sold < listedQuantity; sold += 1n) {
          fees += quote({ feeBps, unitPriceGold, quantity: 1n, soldQuantity: sold, listedQuantity }).feeGold;
        }
        expect(fees).toBe(quote({ feeBps, unitPriceGold, quantity: listedQuantity, listedQuantity }).feeGold);
      }
    }
  });
});

describe("limites e entradas inválidas da cotação", () => {
  test("aceita o acumulado exatamente no máximo de bigint e recusa um acima", () => {
    // 9.223.372.036.854.775.807 = 7 × 7 × 73 × 127 × 337 × 92.737 × 649.657.
    const atLimit = quote({ unitPriceGold: bigintMax, quantity: 1n, listedQuantity: 1n, feeBps: 500 });
    expect(atLimit.totalGold).toBe(bigintMax);
    expect(atLimit.feeGold + atLimit.netGold).toBe(bigintMax);
    expect(maxMarketAmount).toBe(bigintMax);

    expect(() => quote({ unitPriceGold: bigintMax, quantity: 2n, listedQuantity: 2n })).toThrow(MarketLimitError);
    expect(() => quote({ unitPriceGold: bigintMax, quantity: 1n, soldQuantity: 1n, listedQuantity: 2n })).toThrow(MarketLimitError);
    expect(() => quote({ unitPriceGold: (bigintMax / 2n) + 1n, quantity: 2n, listedQuantity: 2n })).toThrow(MarketLimitError);
    // Total da compra cabe, mas o acumulado depois dela não.
    expect(() => quote({ unitPriceGold: bigintMax / 2n, quantity: 1n, soldQuantity: 2n, listedQuantity: 3n })).toThrow(MarketLimitError);
    // Duas unidades de metade do máximo (arredondado para baixo) cabem.
    expect(quote({ unitPriceGold: bigintMax / 2n, quantity: 2n, listedQuantity: 2n }).totalGold).toBe((bigintMax / 2n) * 2n);
  });

  test("a taxa no limite não perde precisão", () => {
    const result = quote({ unitPriceGold: bigintMax, quantity: 1n, listedQuantity: 1n, feeBps: 10_000 });
    expect(result).toMatchObject({ feeGold: bigintMax, netGold: 0n });
    const half = quote({ unitPriceGold: bigintMax, quantity: 1n, listedQuantity: 1n, feeBps: 5_000 });
    expect(half.feeGold).toBe((bigintMax + 1n) / 2n);
  });

  test.each<[string, Partial<MarketPurchaseInput>]>([
    ["preço abaixo do mínimo", { unitPriceGold: 0n }],
    ["preço negativo", { unitPriceGold: -5n }],
    ["preço acima do bigint", { unitPriceGold: bigintMax + 1n }],
    ["quantidade zero", { quantity: 0n }],
    ["quantidade negativa", { quantity: -1n }],
    ["vendido negativo", { soldQuantity: -1n }],
    ["anunciado zero", { listedQuantity: 0n }],
    ["compra além do restante", { quantity: 4n, soldQuantity: 7n, listedQuantity: 10n }],
    ["vendido já esgota o anúncio", { quantity: 1n, soldQuantity: 10n, listedQuantity: 10n }],
    ["taxa negativa", { feeBps: -1 }],
    ["taxa acima de 10.000", { feeBps: 10_001 }],
    ["taxa fracionária", { feeBps: 12.5 }],
    ["taxa NaN", { feeBps: Number.NaN }],
  ])("recusa %s", (_name, overrides) => {
    expect(() => quote(overrides)).toThrow(RangeError);
  });

  test("recusa tipos que não são BigInt", () => {
    expect(() => quote({ unitPriceGold: 7 as unknown as bigint })).toThrow(RangeError);
    expect(() => quote({ quantity: "3" as unknown as bigint })).toThrow(RangeError);
    expect(() => quote({ soldQuantity: 0 as unknown as bigint })).toThrow(RangeError);
  });

  test("respeita o preço mínimo das regras recebidas", () => {
    const strict = mutate((draft) => { draft.minUnitPriceGold = 10n; });
    expect(() => quoteMarketPurchase(strict, input({ unitPriceGold: 9n }))).toThrow(RangeError);
    expect(quoteMarketPurchase(strict, input({ unitPriceGold: 10n })).totalGold).toBe(30n);
  });

  test("não altera entrada nem regras e é determinística", () => {
    const purchase = Object.freeze(input({ quantity: 4n, soldQuantity: 2n }));
    const before = { ...purchase };
    const first = quoteMarketPurchase(marketRules, purchase);
    expect(purchase).toEqual(before);
    expect(quoteMarketPurchase(marketRules, purchase)).toEqual(first);
    expect(marketRules.feeBps).toBe(500);
    expect(Object.isFrozen(first)).toBe(false);
  });
});

describe("expiração do anúncio", () => {
  test.each([1, 3, 7])("soma %s dia(s) ao instante de criação", (days) => {
    expect(calculateMarketListingExpiry(marketRules, 1_700_000_000_000, days * dayMs)).toBe(1_700_000_000_000 + days * dayMs);
  });

  test("aceita criação em 0", () => {
    expect(calculateMarketListingExpiry(marketRules, 0, dayMs)).toBe(dayMs);
  });

  test.each([0, -dayMs, dayMs - 1, 2 * dayMs, 30 * dayMs, 1.5 * dayMs, Number.NaN])("recusa a duração %s", (duration) => {
    expect(() => calculateMarketListingExpiry(marketRules, 0, duration)).toThrow(RangeError);
  });

  test("recusa instante de criação inválido ou resultado fora da faixa segura", () => {
    expect(() => calculateMarketListingExpiry(marketRules, -1, dayMs)).toThrow(RangeError);
    expect(() => calculateMarketListingExpiry(marketRules, 1.5, dayMs)).toThrow(RangeError);
    expect(() => calculateMarketListingExpiry(marketRules, Number.MAX_SAFE_INTEGER, dayMs)).toThrow(RangeError);
  });

  test("não altera as regras", () => {
    const rules = mutate(() => {});
    const before = structuredClone(rules);
    calculateMarketListingExpiry(rules, 10, dayMs);
    expect(rules).toEqual(before);
  });
});
