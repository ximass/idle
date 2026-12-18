import { describe, expect, test, vi } from "vitest";
import { currentContent } from "../packages/game-content/src/index.js";
import { main } from "../apps/simulator/src/cli.js";
import {
  dustEffectivePrices, economyReference, enhancementExpectedCosts, merchantArbitrage, professionUnitCosts,
} from "../apps/simulator/src/economy-reference.js";
import { type EconomyDay, equipmentByTierAndRarity, measureByLevelBand } from "../apps/simulator/src/economy.js";

function run(args: readonly string[]) {
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
  try {
    return { code: main([...args]), out: stdout.mock.calls.map(([chunk]) => String(chunk)).join("") };
  } finally {
    stdout.mockRestore();
    stderr.mockRestore();
  }
}

const idle = { solo: 0, dungeon: 0, gathering: 0, crafting: 0, idle: 0 };

function day(dayNumber: number, levels: readonly number[], ledger: EconomyDay["ledger"], soloMs = 3_600_000): EconomyDay {
  return {
    day: dayNumber, ledger, characterMs: { ...idle, solo: soloMs }, expeditions: 0, deaths: 0, suppliesEnds: 0, dungeonClears: 0,
    enhancementAttempts: 0, enhancementSuccesses: 0, gold: 0n, potions: 0n, dust: 0n, equipmentHeld: 0, levels,
  };
}

const row = (flowId: string, flowClass: "emission" | "removal", asset: "gold" | "stacks" | "equipment", quantity: bigint, extra: Partial<EconomyDay["ledger"][number]> = {}) =>
  ({ day: 1, flowId, flowClass, asset, itemId: null, tier: null, rarity: null, quantity, ...extra });

describe("medições econômicas (M4.07.d)", () => {
  test("o custo esperado do aprimoramento até +10 repete o da M4.02 e escala pelo patamar", () => {
    const [first, second, third] = enhancementExpectedCosts(currentContent.enhancement);
    expect(first?.levels.at(-1)).toEqual({ targetLevel: 10, successBps: 800, attempts: 40.89, gold: 4023.16, dust: 415.27 });
    expect(second?.levels.at(-1)?.gold).toBeCloseTo(3 * 4023.16, 1);
    expect(third?.levels.at(-1)?.dust).toBeCloseTo(6 * 415.27, 1);
    for (const tier of [first, second, third]) {
      const golds = tier?.levels.map(({ gold }) => gold) ?? [];
      expect(golds).toEqual(golds.toSorted((a, b) => a - b));
    }
  });

  test("o preço efetivo do pó é o ouro que se deixa de receber do Mercador ou o custo de fabricar", () => {
    const { opportunity, crafted } = dustEffectivePrices();
    expect(opportunity.find(({ tierIndex, rarity }) => tierIndex === 0 && rarity === "common"))
      .toMatchObject({ dust: 3, merchantPrice: 6, goldPerDust: 2 });
    expect(opportunity.find(({ tierIndex, rarity }) => tierIndex === 2 && rarity === "legendary"))
      .toMatchObject({ dust: 288, merchantPrice: 1500, goldPerDust: 5.21 });
    // Anel de cobre: 2 lingotes a 4 de ouro e 10 de ouro da receita, para 3 de pó.
    expect(crafted.find(({ recipeId }) => recipeId === "cast-copper-ring")).toMatchObject({ inputsAtMerchant: 8, goldCost: 10, dust: 3, productionGoldPerDust: 6 });
    // Insumos sem preço no Mercador (fragmentos) deixam o custo de produção indefinido.
    expect(crafted.find(({ recipeId }) => recipeId === "forge-tuskbreaker-axe")?.productionGoldPerDust).toBeNull();
  });

  test("o custo de profissão por unidade segue a cadeia de coleta e fabricação", () => {
    const costs = professionUnitCosts(currentContent.professions);
    expect(costs.get("copper-ore")).toEqual({ ms: 30_000, gold: 0, minimumLevel: 1 });
    expect(costs.get("copper-ingot")).toEqual({ ms: 20_000 + 3 * 30_000, gold: 0, minimumLevel: 1 });
    expect(costs.get("silverleaf")?.ms).toBeCloseTo(30_000 / 1.1, 6);
    expect(costs.get("minor-health-potion")?.ms).toBeLessThan((20_000 + (3 * 30_000) / 1.1) / 2 + 1e-9);
    // Itens que só caem em combate não têm custo de profissão.
    expect(costs.has("wolf-pelt")).toBe(false);
  });

  test("a arbitragem mede margem por unidade e ouro por hora da cadeia completa", () => {
    const { recipes, gathering } = merchantArbitrage();
    expect(recipes.find(({ recipeId }) => recipeId === "smelt-copper-ingot")).toMatchObject({
      inputsAtMerchant: 3, productAtMerchant: 4, marginPerUnit: 1, marginPerCraftingHour: 180, chainGoldPerCharacterHour: 130.91,
    });
    expect(recipes.find(({ recipeId }) => recipeId === "tan-wolf-leather")?.chainGoldPerCharacterHour).toBeNull();
    expect(recipes.find(({ recipeId }) => recipeId === "brew-minor-health-potion")?.productAtMerchant).toBeNull();
    expect(gathering.find(({ nodeId }) => nodeId === "green-fields:copper-vein")).toMatchObject({ unitsPerHour: 120, goldPerHour: 120 });
    expect(economyReference().configuration.professions).toBe(currentContent.professions.version);
  });

  test("a medição por faixa agrupa pelo nível mais alto do dia e soma o mesmo ledger", () => {
    const days = [
      day(1, [3, 9, 1], [row("combat-rewards", "emission", "gold", 100n), row("quest-reward", "emission", "gold", 50n),
        row("potion-consumption", "removal", "stacks", -4n, { itemId: "minor-health-potion" }),
        row("combat-rewards", "emission", "stacks", 2n, { itemId: "minor-health-potion" })]),
      day(2, [10, 2, 2], [row("combat-rewards", "emission", "gold", 300n), row("enhancement", "removal", "gold", -30n),
        row("combat-rewards", "emission", "equipment", 1n, { itemId: "iron-cap", tier: 0, rarity: "uncommon" }),
        row("merchant-sale", "removal", "equipment", -1n, { itemId: "iron-cap", tier: 0, rarity: "uncommon" })]),
    ];
    const bands = measureByLevelBand(days);
    expect(bands.map(({ band, days: selected }) => [band, selected])).toEqual([["1-9", [1]], ["10-19", [2]]]);
    expect(bands[0]?.gold).toMatchObject({ emission: "150", removal: "0", removalShare: 0, emissionPerProductiveHour: 150 });
    expect(bands[0]?.potions).toEqual({ produced: "2", consumed: "4", ratio: 0.5 });
    expect(bands[1]?.gold).toMatchObject({ emission: "300", removal: "30", removalShare: 0.1 });
    expect(bands[1]?.equipment).toEqual([{ tier: 0, rarity: "uncommon", emitted: 1, removed: 1 }]);
    expect(equipmentByTierAndRarity(days.flatMap(({ ledger }) => ledger))).toEqual(bands[1]?.equipment);
  });

  test("o CLI imprime as tabelas em JSON e a arbitragem em CSV", () => {
    const json = run(["--activity", "economy-reference"]);
    expect(json.code).toBe(0);
    expect(Object.keys(JSON.parse(json.out) as object)).toEqual(["configuration", "enhancement", "dust", "arbitrage"]);
    const csv = run(["--activity", "economy-reference", "--format", "csv"]);
    expect(csv.out.split("\r\n")[0]).toMatch(/^recipeId,professionId,minimumLevel,product,/);
  });
});
