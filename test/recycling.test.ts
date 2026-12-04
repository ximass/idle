import { describe, expect, test } from "vitest";
import {
  enhancementInventoryContent, enhancementRules, recyclingRules,
} from "../packages/game-content/src/index.js";
import {
  matchesRecyclingRule, quoteEnhancement, quoteRecycling, resolveEnhancementAttempt, validateRecyclingRule, validateRecyclingRules,
} from "../packages/game-engine/src/index.js";
import {
  type EnhancementState, equipmentRarities, equipmentSlots, type RecyclingCandidate, type RecyclingRule, type RecyclingRules,
} from "../packages/game-types/src/index.js";

type Mutable<T> = {
  -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? Mutable<U>[] : T[K] extends object ? Mutable<T[K]> : T[K];
};

function mutate(change: (draft: Mutable<RecyclingRules>) => void): RecyclingRules {
  const draft = structuredClone(recyclingRules) as Mutable<RecyclingRules>;
  change(draft);
  return draft;
}

const validate = (rules: RecyclingRules) => validateRecyclingRules(rules, enhancementInventoryContent, enhancementRules);

function candidate(overrides: Partial<RecyclingCandidate> = {}): RecyclingCandidate {
  return {
    id: "item-1", slot: "head", rarity: "common", minimumLevel: 1, enhancementLevel: 0, investedDust: 0n, equipped: false, ...overrides,
  };
}

describe("regras de reciclagem da M4.02", () => {
  test("são válidas, congeladas e coerentes com as regras de aprimoramento", () => {
    expect(() => validate(recyclingRules)).not.toThrow();
    expect(() => validateRecyclingRules(recyclingRules, enhancementInventoryContent)).not.toThrow();
    expect(recyclingRules.version).toBe("recycling-0.1.0-experimental.1");
    expect(recyclingRules.inventoryVersion).toBe(enhancementRules.inventoryVersion);
    expect(recyclingRules.dustItemId).toBe(enhancementRules.dustItemId);
    expect(recyclingRules.investedDustReturnBps).toBe(5_000);
    expect(Object.isFrozen(recyclingRules)).toBe(true);
    expect(Object.isFrozen(recyclingRules.baseDust)).toBe(true);
    expect(recyclingRules.tiers.map(({ minimumLevel }) => minimumLevel)).toEqual(enhancementRules.tiers.map(({ minimumLevel }) => minimumLevel));
  });

  test("a tabela de pó base cresce com a raridade e com o patamar", () => {
    const table = recyclingRules.tiers.map((_tier, tierIndex) => equipmentRarities.map((rarity) => {
      const { entries } = quoteRecycling(recyclingRules, [
        candidate({ rarity, minimumLevel: recyclingRules.tiers[tierIndex]?.minimumLevel ?? 1 }),
      ]);
      return Number(entries[0]?.baseDust);
    }));
    expect(table).toEqual([
      [3, 6, 12, 24, 48],
      [9, 18, 36, 72, 144],
      [18, 36, 72, 144, 288],
    ]);
  });

  test("reciclar um item Comum de patamar 1 rende pó para uma a duas tentativas iniciais", () => {
    const { totalDust } = quoteRecycling(recyclingRules, [candidate({ rarity: "common", minimumLevel: 3 })]);
    expect(totalDust).toBe(3n);
    const { dustCost } = quoteEnhancement(enhancementRules, 3, 0);
    const attempts = Number(totalDust) / Number(dustCost);
    expect(attempts).toBeGreaterThanOrEqual(1);
    expect(attempts).toBeLessThanOrEqual(2);
    // O mesmo vale para um item Comum de qualquer patamar frente às etapas iniciais do próprio patamar.
    for (const minimumLevel of [1, 6, 10]) {
      const dust = quoteRecycling(recyclingRules, [candidate({ minimumLevel })]).totalDust;
      const cost = quoteEnhancement(enhancementRules, minimumLevel, 0).dustCost;
      expect(Number(dust) / Number(cost), `patamar de ${minimumLevel}`).toBeGreaterThanOrEqual(1);
      expect(Number(dust) / Number(cost), `patamar de ${minimumLevel}`).toBeLessThanOrEqual(2);
    }
  });
});

describe("cotação da reciclagem", () => {
  test("devolve 50% do pó investido em sucessos, arredondado para baixo, além do pó base", () => {
    const quote = quoteRecycling(recyclingRules, [candidate({ rarity: "uncommon", minimumLevel: 6, enhancementLevel: 3, investedDust: 51n })]);
    expect(quote.entries).toEqual([{ id: "item-1", tierIndex: 1, baseDust: 18n, returnedDust: 25n, dust: 43n }]);
    expect(quote.totalDust).toBe(43n);
    // 1 de pó investido devolve 0; 3 devolvem 1; 4 devolvem 2.
    const returned = (investedDust: bigint, enhancementLevel = 1) =>
      quoteRecycling(recyclingRules, [candidate({ enhancementLevel, investedDust })]).entries[0]?.returnedDust;
    expect([returned(1n), returned(3n), returned(4n), returned(1_000_001n)]).toEqual([0n, 1n, 2n, 500_000n]);
  });

  test("a falha não devolve nada: só o pó das tentativas bem-sucedidas conta", () => {
    let state: EnhancementState = { level: 0, investedDust: 0n };
    let spent = 0n;
    // Duas falhas e dois sucessos no patamar 2, a partir de +2.
    state = resolveEnhancementAttempt(enhancementRules, 6, { level: 0, investedDust: 0n }, 0).state;
    state = resolveEnhancementAttempt(enhancementRules, 6, state, 0).state;
    const successesDust = state.investedDust;
    for (const roll of [9_999, 9_999]) {
      const attempt = resolveEnhancementAttempt(enhancementRules, 6, state, roll);
      spent += attempt.quote.dustCost;
      state = attempt.state;
    }
    expect(spent).toBeGreaterThan(0n);
    expect(state.investedDust).toBe(successesDust);
    const quote = quoteRecycling(recyclingRules, [
      candidate({ minimumLevel: 6, enhancementLevel: state.level, investedDust: state.investedDust }),
    ]);
    expect(quote.entries[0]?.returnedDust).toBe(successesDust / 2n);
  });

  test("soma vários itens, preserva a ordem e não devolve ouro", () => {
    const quote = quoteRecycling(recyclingRules, [
      candidate({ id: "b", rarity: "rare", minimumLevel: 10 }),
      candidate({ id: "a", rarity: "common", minimumLevel: 1 }),
      candidate({ id: "c", rarity: "epic", minimumLevel: 8, enhancementLevel: 2, investedDust: 20n }),
    ]);
    expect(quote.entries.map(({ id }) => id)).toEqual(["b", "a", "c"]);
    expect(quote.entries.map(({ dust }) => dust)).toEqual([72n, 3n, 82n]);
    expect(quote.totalDust).toBe(157n);
    expect(Object.keys(quote)).toEqual(["entries", "totalDust"]);
    expect(quoteRecycling(recyclingRules, [])).toEqual({ entries: [], totalDust: 0n });
  });

  test("recusa item equipado, IDs repetidos e estados inválidos", () => {
    expect(() => quoteRecycling(recyclingRules, [candidate({ equipped: true })])).toThrow(/item equipado não pode ser reciclado/);
    expect(() => quoteRecycling(recyclingRules, [candidate(), candidate()])).toThrow(/item repetido/);
    expect(() => quoteRecycling(recyclingRules, [candidate({ id: "" })])).toThrow(/identificador inválido/);
    expect(() => quoteRecycling(recyclingRules, [candidate({ rarity: "mythic" as "common" })])).toThrow(/raridade desconhecida/);
    expect(() => quoteRecycling(recyclingRules, [candidate({ minimumLevel: 0 })])).toThrow(/itemMinimumLevel/);
    expect(() => quoteRecycling(recyclingRules, [candidate({ enhancementLevel: 11, investedDust: 100n })])).toThrow(/level/);
    expect(() => quoteRecycling(recyclingRules, [candidate({ enhancementLevel: 0, investedDust: 4n })])).toThrow(/sem aprimoramento/);
    expect(() => quoteRecycling(recyclingRules, [candidate({ enhancementLevel: 2, investedDust: -2n })])).toThrow(/investedDust/);
  });

  test("não altera as entradas", () => {
    const items = Object.freeze([Object.freeze(candidate({ enhancementLevel: 2, investedDust: 9n }))]);
    const first = quoteRecycling(recyclingRules, items);
    const second = quoteRecycling(recyclingRules, items);
    expect(first).toEqual(second);
    expect(items[0]).toEqual(candidate({ enhancementLevel: 2, investedDust: 9n }));
  });

  test("reciclar o item recém-aprimorado nunca devolve mais pó do que o investido mais o pó base", () => {
    // Anti-ciclo: com a fração abaixo de 100%, aprimorar e reciclar nunca cria pó além do pó base do item.
    let state: EnhancementState = { level: 0, investedDust: 0n };
    for (let step = 0; step < 10; step += 1) state = resolveEnhancementAttempt(enhancementRules, 10, state, 0).state;
    const [entry] = quoteRecycling(recyclingRules, [
      candidate({ minimumLevel: 10, enhancementLevel: state.level, investedDust: state.investedDust }),
    ]).entries;
    expect(entry?.returnedDust).toBeLessThan(state.investedDust);
  });
});

describe("regra automática de reciclagem (D-316)", () => {
  const rule: RecyclingRule = { maxRarity: "uncommon", maxMinimumLevel: 6, includeEnhanced: false };

  test("casa quando raridade, nível mínimo e slot atendem à regra", () => {
    expect(matchesRecyclingRule(rule, candidate())).toBe(true);
    expect(matchesRecyclingRule(rule, candidate({ rarity: "uncommon", minimumLevel: 6 }))).toBe(true);
    expect(matchesRecyclingRule(rule, candidate({ rarity: "rare" }))).toBe(false);
    expect(matchesRecyclingRule(rule, candidate({ minimumLevel: 7 }))).toBe(false);
    const withSlot: RecyclingRule = { ...rule, slot: "feet" };
    expect(matchesRecyclingRule(withSlot, candidate({ slot: "feet" }))).toBe(true);
    expect(matchesRecyclingRule(withSlot, candidate({ slot: "head" }))).toBe(false);
    for (const slot of equipmentSlots) expect(matchesRecyclingRule(rule, candidate({ slot }))).toBe(true);
  });

  test("a fronteira de raridade e de nível é inclusiva em todas as raridades", () => {
    for (const [index, maxRarity] of equipmentRarities.entries()) {
      const limited: RecyclingRule = { maxRarity, maxMinimumLevel: 10, includeEnhanced: false };
      equipmentRarities.forEach((rarity, rarityIndex) => {
        expect(matchesRecyclingRule(limited, candidate({ rarity })), `${rarity} até ${maxRarity}`).toBe(rarityIndex <= index);
      });
    }
    const limited: RecyclingRule = { maxRarity: "legendary", maxMinimumLevel: 3, includeEnhanced: false };
    expect([2, 3, 4].map((minimumLevel) => matchesRecyclingRule(limited, candidate({ minimumLevel })))).toEqual([true, true, false]);
  });

  test("itens aprimorados ficam excluídos por padrão e só casam com includeEnhanced", () => {
    const enhanced = candidate({ enhancementLevel: 1, investedDust: 2n });
    expect(matchesRecyclingRule(rule, enhanced)).toBe(false);
    expect(matchesRecyclingRule({ ...rule, includeEnhanced: true }, enhanced)).toBe(true);
    expect(matchesRecyclingRule({ ...rule, includeEnhanced: true }, candidate())).toBe(true);
    // Mesmo um item aprimorado que atende a todos os outros critérios continua de fora sem a opção.
    for (const enhancementLevel of [1, 5, 10]) {
      expect(matchesRecyclingRule(rule, candidate({ enhancementLevel, investedDust: 100n }))).toBe(false);
    }
  });

  test("item equipado nunca casa, mesmo com a regra mais permissiva", () => {
    const permissive: RecyclingRule = { maxRarity: "legendary", maxMinimumLevel: 1_000, includeEnhanced: true };
    expect(matchesRecyclingRule(permissive, candidate())).toBe(true);
    expect(matchesRecyclingRule(permissive, candidate({ equipped: true }))).toBe(false);
    expect(matchesRecyclingRule(permissive, candidate({ equipped: true, enhancementLevel: 3, investedDust: 9n }))).toBe(false);
  });

  test("valida a regra e os dados do item", () => {
    expect(() => validateRecyclingRule(rule)).not.toThrow();
    expect(() => validateRecyclingRule({ ...rule, maxRarity: "mythic" as "common" })).toThrow(/maxRarity/);
    expect(() => validateRecyclingRule({ ...rule, maxMinimumLevel: 0 })).toThrow(/maxMinimumLevel/);
    expect(() => validateRecyclingRule({ ...rule, maxMinimumLevel: 2.5 })).toThrow(/maxMinimumLevel/);
    expect(() => validateRecyclingRule({ ...rule, slot: "wings" as "head" })).toThrow(/slot/);
    expect(() => validateRecyclingRule({ ...rule, includeEnhanced: undefined as unknown as boolean })).toThrow(/includeEnhanced/);
    expect(() => matchesRecyclingRule({ ...rule, maxMinimumLevel: -1 }, candidate())).toThrow(/maxMinimumLevel/);
    expect(() => matchesRecyclingRule(rule, candidate({ enhancementLevel: 11 }))).toThrow(/enhancementLevel/);
    expect(() => matchesRecyclingRule(rule, candidate({ slot: "wings" as "head" }))).toThrow(/slot/);
    expect(() => matchesRecyclingRule(rule, candidate({ equipped: "no" as unknown as boolean }))).toThrow(/equipped/);
  });

  test("não altera a regra nem o item", () => {
    const frozenRule = Object.freeze({ ...rule });
    const item = Object.freeze(candidate({ enhancementLevel: 2, investedDust: 9n }));
    expect(matchesRecyclingRule(frozenRule, item)).toBe(false);
    expect(frozenRule).toEqual(rule);
    expect(item).toEqual(candidate({ enhancementLevel: 2, investedDust: 9n }));
  });
});

describe("validação das regras de reciclagem", () => {
  test("recusa catálogo incompatível, pó ausente e divergência das regras de aprimoramento", () => {
    expect(() => validateRecyclingRules(recyclingRules, { ...enhancementInventoryContent, version: "inventory-x" })).toThrow(/inventoryVersion/);
    expect(() => validate(mutate((draft) => { draft.dustItemId = "unknown-dust"; }))).toThrow(/dustItemId/);
    expect(() => validate(mutate((draft) => { draft.dustItemId = "copper-ore"; }))).toThrow(/difere do pó/);
    expect(() => validate(mutate((draft) => { draft.version = "Inválida"; }))).toThrow(/version/);
    expect(() => validate(mutate((draft) => { const tier = draft.tiers[1]; if (tier) tier.minimumLevel = 7; })))
      .toThrow(/patamares diferentes/);
    expect(() => validate(mutate((draft) => { draft.tiers.pop(); }))).toThrow(/patamares diferentes/);
    expect(() => validateRecyclingRules(recyclingRules, enhancementInventoryContent, { ...enhancementRules, inventoryVersion: "inventory-x" }))
      .toThrow(/difere das regras de aprimoramento/);
  });

  test("recusa pó base que não cresce com a raridade ou fora do limite", () => {
    expect(() => validate(mutate((draft) => { draft.baseDust.rare = 6; }))).toThrow(/baseDust\.rare: o pó base precisa crescer/);
    expect(() => validate(mutate((draft) => { draft.baseDust.common = 0; }))).toThrow(/baseDust\.common/);
    expect(() => validate(mutate((draft) => { draft.baseDust.legendary = 1.5; }))).toThrow(/baseDust\.legendary/);
    expect(() => validate(mutate((draft) => { delete (draft.baseDust as Partial<typeof draft.baseDust>).epic; }))).toThrow(/baseDust\.epic/);
  });

  test("recusa multiplicadores e patamares inválidos", () => {
    expect(() => validate(mutate((draft) => { const tier = draft.tiers[0]; if (tier) tier.dustMultiplier = 0; }))).toThrow(/dustMultiplier/);
    expect(() => validate(mutate((draft) => { const tier = draft.tiers[2]; if (tier) tier.dustMultiplier = 2; }))).toThrow(/o pó não pode diminuir com o patamar/);
    expect(() => validate(mutate((draft) => { draft.tiers = []; }))).toThrow(/tiers/);
    expect(() => validate(mutate((draft) => { const tier = draft.tiers[0]; if (tier) tier.minimumLevel = 3; }))).toThrow(/primeiro patamar começa no nível 1/);
  });

  test("a fração devolvida do pó investido fica entre 0 e menos de 100%", () => {
    expect(() => validate(mutate((draft) => { draft.investedDustReturnBps = 0; }))).not.toThrow();
    expect(() => validate(mutate((draft) => { draft.investedDustReturnBps = 9_999; }))).not.toThrow();
    for (const value of [10_000, 10_001, -1, 0.5, Number.NaN]) {
      expect(() => validate(mutate((draft) => { draft.investedDustReturnBps = value; })), `fração ${value}`).toThrow(/investedDustReturnBps/);
    }
  });
});
