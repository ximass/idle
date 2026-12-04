import { marketRules } from "@medieval-rpg/game-content";
import { expect, test } from "vitest";
import { currentMarketRules, loadMarketRules, marketRulesCatalogs, marketRulesFor } from "../src/market/market-rules.js";

test("o registro resolve as regras pela versão e a vigente é a última registrada", () => {
  expect(marketRulesCatalogs).toEqual([marketRules]);
  expect(currentMarketRules).toBe(marketRules);
  expect(marketRulesFor(marketRules.version)).toBe(marketRules);
  expect(marketRulesFor("market-desconhecido")).toBeUndefined();
});

test("o boot recusa regras inválidas, versões repetidas e registro vazio", () => {
  const next = { ...marketRules, version: "market-0.1.0-experimental.2", feeBps: 300 };
  expect(loadMarketRules([marketRules, next]).map(({ version }) => version)).toEqual([marketRules.version, next.version]);
  expect(() => loadMarketRules([])).toThrow();
  expect(() => loadMarketRules([marketRules, marketRules])).toThrow(/duplicada/);
  expect(() => loadMarketRules([{ ...marketRules, feeBps: 10_001 }])).toThrow();
  expect(() => loadMarketRules([{ ...marketRules, listingDurationsMs: [] }])).toThrow();
  expect(() => loadMarketRules([{ ...marketRules, minUnitPriceGold: 0n }])).toThrow();
});
