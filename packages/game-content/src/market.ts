import type { MarketRules } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";

const dayMs = 24 * 3_600_000;

/**
 * Regras do marketplace da M4.03 (D-321 a D-323): taxa de 5% paga pelo vendedor, durações de 1, 3 e 7 dias e preço
 * mínimo de 1 de ouro por unidade. Valores iniciais, calibráveis na M4.07.
 */
export const marketRules = freezeFixture<MarketRules>({
  version: "market-0.1.0-experimental.1",
  feeBps: 500,
  listingDurationsMs: [1 * dayMs, 3 * dayMs, 7 * dayMs],
  minUnitPriceGold: 1n,
});
