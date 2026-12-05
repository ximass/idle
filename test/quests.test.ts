import { describe, expect, test } from "vitest";
import { evaluateQuests, maxQuestCount, validateQuestCatalog } from "../packages/game-engine/src/index.js";
import type {
  EnhancementItemCatalog,
  QuestCatalog,
  QuestDefinition,
  QuestFacts,
  QuestObjective,
  QuestProgress,
} from "../packages/game-types/src/index.js";

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

// Fixtures de teste: o conteúdo real das missões ainda não foi aprovado.
const inventory: EnhancementItemCatalog = {
  version: "inventory-test.1",
  stackIds: ["health-potion", "pine-wood", "iron-ore", "enhancement-dust"],
  equipment: [{ id: "apprentice-sword", minimumLevel: 1 }],
};
const rules = { dustItemId: "enhancement-dust", inventoryVersion: "inventory-test.1" } as const;

function deepFreeze<T>(value: T): T {
  if (typeof value === "object" && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) deepFreeze(child);
  }
  return value;
}

const emptyFacts: QuestFacts = {
  characterCount: 0,
  highestCharacterLevel: 0,
  highestAllocatedAttributePoints: 0,
  highestLearnedSkillCount: 0,
  locationVictories: {},
  dungeonClears: 0,
  arenaTrainingMatches: 0,
  professionLevels: {},
  craftedUnits: {},
  merchantPurchases: 0,
  merchantSales: 0,
  marketListings: 0,
};

const facts = (overrides: Partial<QuestFacts> = {}): QuestFacts => ({ ...emptyFacts, ...overrides });

const quest = (id: string, order: number, objective: QuestObjective, extra: Partial<QuestDefinition> = {}): QuestDefinition => ({
  id, order, objective, reward: { gold: 10n }, ...extra,
});

function catalogOf(quests: readonly QuestDefinition[], overrides: Partial<QuestCatalog> = {}): QuestCatalog {
  return { version: "quests-test.1", inventoryVersion: inventory.version, quests, ...overrides };
}

const single = (objective: QuestObjective): QuestCatalog => catalogOf([quest("only-quest", 1, objective)]);

const chain = (): QuestCatalog => catalogOf([
  quest("first-steps", 1, { kind: "character-count", target: 1 }),
  quest("grow-stronger", 2, { kind: "character-level", target: 3 }, { requires: "first-steps", reward: { gold: 50n, stacks: [{ itemId: "health-potion", quantity: 3n }] } }),
  quest("trade-goods", 3, { kind: "merchant-trade", target: 2 }, { reward: { stacks: [{ itemId: "pine-wood", quantity: 10n }] } }),
  quest("first-listing", 4, { kind: "market-listing", target: 1 }, { requires: "trade-goods" }),
]);

const ids = (progress: readonly QuestProgress[]) => progress.map(({ questId }) => questId);
const states = (progress: readonly QuestProgress[]) => progress.map(({ state }) => state);

/** Estado da única missão, com o fato no alvo exato e no alvo menos um. */
function boundary(objective: QuestObjective, atTarget: QuestFacts, belowTarget: QuestFacts): void {
  const catalog = single(objective);
  expect(() => validateQuestCatalog(catalog, inventory, rules)).not.toThrow();
  const [reached] = evaluateQuests(catalog, atTarget, []);
  expect(reached).toMatchObject({ state: "claimable", current: objective.target, target: objective.target });
  const [short] = evaluateQuests(catalog, belowTarget, []);
  expect(short).toMatchObject({ state: "active", current: objective.target - 1, target: objective.target });
}

describe("objetivos derivados de fatos", () => {
  test("character-count", () => {
    boundary({ kind: "character-count", target: 2 }, facts({ characterCount: 2 }), facts({ characterCount: 1 }));
  });

  test("character-level", () => {
    boundary({ kind: "character-level", target: 5 }, facts({ highestCharacterLevel: 5 }), facts({ highestCharacterLevel: 4 }));
  });

  test("attribute-points-allocated", () => {
    boundary(
      { kind: "attribute-points-allocated", target: 2 },
      facts({ highestAllocatedAttributePoints: 2 }),
      facts({ highestAllocatedAttributePoints: 1 }),
    );
  });

  test("skill-learned", () => {
    boundary({ kind: "skill-learned", target: 1 }, facts({ highestLearnedSkillCount: 1 }), facts({ highestLearnedSkillCount: 0 }));
  });

  test("location-victories conta só a localidade pedida", () => {
    const objective: QuestObjective = { kind: "location-victories", locationId: "green-fields", target: 10 };
    boundary(
      objective,
      facts({ locationVictories: { "green-fields": 10 } }),
      facts({ locationVictories: { "green-fields": 9, "boar-den": 500 } }),
    );
    expect(evaluateQuests(single(objective), facts({ locationVictories: { "boar-den": 500 } }), [])[0]).toMatchObject({ state: "active", current: 0 });
  });

  test("dungeon-clears", () => {
    boundary({ kind: "dungeon-clears", target: 3 }, facts({ dungeonClears: 3 }), facts({ dungeonClears: 2 }));
  });

  test("arena-training-matches", () => {
    boundary({ kind: "arena-training-matches", target: 1 }, facts({ arenaTrainingMatches: 1 }), facts({ arenaTrainingMatches: 0 }));
  });

  test("profession-level aceita qualquer profissão ou uma específica", () => {
    boundary({ kind: "profession-level", target: 4 }, facts({ professionLevels: { mining: 4 } }), facts({ professionLevels: { mining: 3, alchemy: 2 } }));
    boundary(
      { kind: "profession-level", professionId: "alchemy", target: 3 },
      facts({ professionLevels: { alchemy: 3 } }),
      facts({ professionLevels: { alchemy: 2, mining: 9 } }),
    );
  });

  test("recipe-crafted soma todas as receitas ou conta uma específica", () => {
    boundary(
      { kind: "recipe-crafted", target: 5 },
      facts({ craftedUnits: { "health-potion-recipe": 3, "iron-ingot": 2 } }),
      facts({ craftedUnits: { "health-potion-recipe": 3, "iron-ingot": 1 } }),
    );
    boundary(
      { kind: "recipe-crafted", recipeId: "iron-ingot", target: 2 },
      facts({ craftedUnits: { "iron-ingot": 2 } }),
      facts({ craftedUnits: { "iron-ingot": 1, "health-potion-recipe": 40 } }),
    );
  });

  test("merchant-trade soma compras e vendas, ou conta só uma direção", () => {
    boundary({ kind: "merchant-trade", target: 3 }, facts({ merchantPurchases: 1, merchantSales: 2 }), facts({ merchantPurchases: 1, merchantSales: 1 }));
    boundary({ kind: "merchant-trade", direction: "buy", target: 2 }, facts({ merchantPurchases: 2 }), facts({ merchantPurchases: 1, merchantSales: 9 }));
    boundary({ kind: "merchant-trade", direction: "sell", target: 2 }, facts({ merchantSales: 2 }), facts({ merchantSales: 1, merchantPurchases: 9 }));
  });

  test("market-listing", () => {
    boundary({ kind: "market-listing", target: 1 }, facts({ marketListings: 1 }), facts({ marketListings: 0 }));
  });

  test("o progresso é limitado ao alvo mesmo com fato muito acima", () => {
    const [progress] = evaluateQuests(single({ kind: "character-level", target: 5 }), facts({ highestCharacterLevel: 1_000_000 }), []);
    expect(progress).toMatchObject({ state: "claimable", current: 5, target: 5 });
  });

  test("nomes herdados do protótipo não vazam: localidade ausente e chaves como __proto__ valem zero", () => {
    const objective: QuestObjective = { kind: "location-victories", locationId: "constructor", target: 1 };
    expect(evaluateQuests(single(objective), facts(), [])[0]).toMatchObject({ state: "active", current: 0 });
  });
});

describe("cadeia linear e reivindicação", () => {
  const solved = facts({ characterCount: 3, highestCharacterLevel: 9, merchantPurchases: 2, marketListings: 1 });

  test("só a primeira não reivindicada pode ser claimable; as seguintes ficam locked com o progresso visível", () => {
    const progress = evaluateQuests(chain(), solved, []);
    expect(ids(progress)).toEqual(["first-steps", "grow-stronger", "trade-goods", "first-listing"]);
    expect(states(progress)).toEqual(["claimable", "locked", "locked", "locked"]);
    expect(progress.map(({ current, target }) => [current, target])).toEqual([[1, 1], [3, 3], [2, 2], [1, 1]]);
  });

  test("a primeira pendente fica active e as demais locked", () => {
    const progress = evaluateQuests(chain(), facts({ characterCount: 1, highestCharacterLevel: 2 }), ["first-steps"]);
    expect(states(progress)).toEqual(["claimed", "active", "locked", "locked"]);
    expect(progress[1]).toMatchObject({ current: 2, target: 3 });
  });

  test("a reivindicação libera a próxima, até a cadeia terminar", () => {
    const claimed: string[] = [];
    for (const [index, id] of ["first-steps", "grow-stronger", "trade-goods", "first-listing"].entries()) {
      const progress = evaluateQuests(chain(), solved, claimed);
      expect(states(progress).filter((state) => state === "claimable")).toHaveLength(1);
      expect(progress[index]?.state).toBe("claimable");
      claimed.push(id);
    }
    const done = evaluateQuests(chain(), solved, claimed);
    expect(states(done)).toEqual(["claimed", "claimed", "claimed", "claimed"]);
    expect(done.every(({ current, target }) => current === target)).toBe(true);
  });

  test("missão reivindicada continua claimed e completa mesmo se o fato regredir", () => {
    const progress = evaluateQuests(chain(), emptyFacts, ["first-steps"]);
    expect(progress[0]).toEqual({ questId: "first-steps", order: 1, state: "claimed", current: 1, target: 1 });
    expect(progress[1]?.state).toBe("active");
  });

  test("a ordem do array de entrada e a dos claimedIds não alteram o resultado", () => {
    const catalog = chain();
    const shuffled = catalogOf([...catalog.quests].reverse());
    expect(evaluateQuests(shuffled, solved, ["grow-stronger", "first-steps"])).toEqual(evaluateQuests(catalog, solved, ["first-steps", "grow-stronger"]));
    expect(ids(evaluateQuests(shuffled, solved, []))).toEqual(ids(evaluateQuests(catalog, solved, [])));
  });

  test("recusa reivindicação fora de ordem, ID desconhecido e repetido", () => {
    expect(() => evaluateQuests(chain(), solved, ["grow-stronger"])).toThrow(/claimedIds: reivindicação fora de ordem/);
    expect(() => evaluateQuests(chain(), solved, ["first-steps", "trade-goods"])).toThrow(/fora de ordem/);
    expect(() => evaluateQuests(chain(), solved, ["missing-quest"])).toThrow(/claimedIds\[0\]: missão desconhecida/);
    expect(() => evaluateQuests(chain(), solved, ["first-steps", "first-steps"])).toThrow(/claimedIds\[1\]: missão repetida/);
  });

  test("recusa fatos inválidos", () => {
    const bad = (overrides: Record<string, unknown>) => () => evaluateQuests(chain(), { ...emptyFacts, ...overrides } as QuestFacts, []);
    expect(bad({ characterCount: -1 })).toThrow(/facts\.characterCount/);
    expect(bad({ highestCharacterLevel: 1.5 })).toThrow(/facts\.highestCharacterLevel/);
    expect(bad({ dungeonClears: Number.MAX_SAFE_INTEGER + 1 })).toThrow(/facts\.dungeonClears/);
    expect(bad({ marketListings: 2n })).toThrow(/facts\.marketListings/);
    expect(bad({ merchantSales: Number.NaN })).toThrow(/facts\.merchantSales/);
    expect(bad({ locationVictories: { "green-fields": -3 } })).toThrow(/facts\.locationVictories/);
    expect(bad({ locationVictories: null })).toThrow(/facts\.locationVictories/);
    expect(bad({ craftedUnits: { "iron-ingot": 0.5 } })).toThrow(/facts\.craftedUnits/);
    expect(bad({ professionLevels: { cooking: 3 } })).toThrow(/facts\.professionLevels\.cooking: profissão inexistente/);
    expect(bad({ professionLevels: { mining: -1 } })).toThrow(/facts\.professionLevels\.mining/);
  });

  test("evaluateQuests recusa catálogo com ordem não contígua ou ID repetido", () => {
    expect(() => evaluateQuests(catalogOf([quest("a-one", 1, { kind: "character-count", target: 1 }), quest("b-two", 3, { kind: "character-count", target: 1 })]), emptyFacts, [])).toThrow(/order/);
    expect(() => evaluateQuests(catalogOf([quest("a-one", 1, { kind: "character-count", target: 1 }), quest("a-one", 2, { kind: "character-count", target: 1 })]), emptyFacts, [])).toThrow(/ID repetido/);
  });
});

describe("validateQuestCatalog", () => {
  const valid = (catalog: QuestCatalog) => validateQuestCatalog(catalog, inventory, rules);
  const withQuests = (change: (quests: Mutable<QuestDefinition>[]) => void): QuestCatalog => {
    const quests = chain().quests.map((entry) => ({ ...entry })) as Mutable<QuestDefinition>[];
    change(quests);
    return catalogOf(quests);
  };
  const patch = (quests: Mutable<QuestDefinition>[], index: number, change: Partial<QuestDefinition>): void => {
    const current = quests[index];
    if (current === undefined) throw new Error(`fixture sem missão ${index}`);
    quests[index] = { ...current, ...change };
  };
  const firstQuest = (catalog: QuestCatalog): QuestDefinition => {
    const [first] = catalog.quests;
    if (first === undefined) throw new Error("fixture sem missão");
    return first;
  };

  test("aceita a cadeia de fixtures, com e sem requires", () => {
    expect(() => valid(chain())).not.toThrow();
  });

  test("aceita um catálogo com o máximo de missões e recusa vazio e acima do máximo", () => {
    const build = (size: number) => catalogOf(Array.from({ length: size }, (_, index) => quest(`step-${index + 1}`, index + 1, { kind: "character-count", target: 1 })));
    expect(() => valid(build(maxQuestCount))).not.toThrow();
    expect(() => valid(build(maxQuestCount + 1))).toThrow(/quests: esperadas de 1 a 10 missões/);
    expect(() => valid(catalogOf([]))).toThrow(/quests: esperadas de 1 a 10 missões/);
  });

  test("recusa versão inválida e inventário incompatível", () => {
    expect(() => valid(catalogOf(chain().quests, { version: "Quests 1" }))).toThrow(/version/);
    expect(() => valid(catalogOf(chain().quests, { version: "" }))).toThrow(/version/);
    expect(() => valid(catalogOf(chain().quests, { inventoryVersion: "inventory-test.2" }))).toThrow(/inventoryVersion: catálogo de inventário incompatível/);
    expect(() => validateQuestCatalog(chain(), inventory, { ...rules, inventoryVersion: "inventory-test.2" })).toThrow(/enhancementRules/);
  });

  test("recusa ID duplicado e ID fora do padrão kebab-case", () => {
    expect(() => valid(withQuests((quests) => { patch(quests, 1, { id: "first-steps" }); }))).toThrow(/quests\[1\]\.id: ID repetido/);
    for (const id of ["First-Steps", "first_steps", "-first", "first--steps", "first steps", "", "a".repeat(65)]) {
      expect(() => valid(withQuests((quests) => { patch(quests, 0, { id }); }))).toThrow(/\.id/);
    }
  });

  test("recusa order duplicado, com lacuna ou fora da faixa", () => {
    expect(() => valid(withQuests((quests) => { patch(quests, 1, { order: 1 }); }))).toThrow(/order/);
    expect(() => valid(withQuests((quests) => { patch(quests, 3, { order: 5 }); }))).toThrow(/order/);
    expect(() => valid(withQuests((quests) => { patch(quests, 0, { order: 0 }); }))).toThrow(/order/);
    expect(() => valid(withQuests((quests) => { patch(quests, 0, { order: 1.5 }); }))).toThrow(/order/);
  });

  test("recusa referência inexistente, ciclo e cadeia não linear em requires", () => {
    expect(() => valid(withQuests((quests) => { patch(quests, 1, { requires: "ghost-quest" }); }))).toThrow(/requires: missão inexistente/);
    expect(() => valid(withQuests((quests) => { patch(quests, 1, { requires: "grow-stronger" }); }))).toThrow(/requires: ciclo/);
    expect(() => valid(withQuests((quests) => { patch(quests, 1, { requires: "trade-goods" }); patch(quests, 2, { requires: "grow-stronger" }); }))).toThrow(/requires: ciclo/);
    expect(() => valid(withQuests((quests) => { patch(quests, 3, { requires: "first-steps" }); }))).toThrow(/requires: a cadeia é linear/);
    expect(() => valid(withQuests((quests) => { patch(quests, 0, { requires: "grow-stronger" }); }))).toThrow(/requires: a primeira missão/);
  });

  test("recusa objetivos inválidos", () => {
    const objective = (value: unknown) => withQuests((quests) => { patch(quests, 0, { objective: value as QuestObjective }); });
    expect(() => valid(objective({ kind: "kill-monsters", target: 1 }))).toThrow(/objective\.kind: tipo de objetivo desconhecido/);
    expect(() => valid(objective(null))).toThrow(/objective/);
    for (const target of [0, -1, 1.5, Number.NaN, 2n, "3", Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => valid(objective({ kind: "character-count", target }))).toThrow(/objective\.target/);
    }
    expect(() => valid(objective({ kind: "location-victories", target: 1 }))).toThrow(/locationId/);
    expect(() => valid(objective({ kind: "location-victories", locationId: "Green Fields", target: 1 }))).toThrow(/locationId/);
    expect(() => valid(objective({ kind: "profession-level", professionId: "cooking", target: 1 }))).toThrow(/professionId: profissão inexistente/);
    expect(() => valid(objective({ kind: "recipe-crafted", recipeId: "", target: 1 }))).toThrow(/recipeId/);
    expect(() => valid(objective({ kind: "merchant-trade", direction: "swap", target: 1 }))).toThrow(/direction/);
  });

  test("recusa recompensa vazia, ouro inválido e quantidade inválida", () => {
    const reward = (value: unknown) => withQuests((quests) => { patch(quests, 0, { reward: value as QuestDefinition["reward"] }); });
    expect(() => valid(reward({}))).toThrow(/reward: recompensa vazia/);
    expect(() => valid(reward({ stacks: [] }))).toThrow(/reward: recompensa vazia/);
    expect(() => valid(reward(null))).toThrow(/reward/);
    for (const gold of [0n, -1n, 10, "10", 9_223_372_036_854_775_808n]) {
      expect(() => valid(reward({ gold }))).toThrow(/reward\.gold/);
    }
    for (const quantity of [0n, -2n, 3, "3", 9_223_372_036_854_775_808n]) {
      expect(() => valid(reward({ stacks: [{ itemId: "health-potion", quantity }] }))).toThrow(/stacks\[0\]\.quantity/);
    }
    expect(() => valid(reward({ gold: 1n, stacks: "health-potion" }))).toThrow(/reward\.stacks/);
    expect(() => valid(reward({ stacks: [{ itemId: "health-potion", quantity: 1n }, { itemId: "health-potion", quantity: 2n }] }))).toThrow(/stacks\[1\]\.itemId: item repetido/);
    expect(() => valid(reward({ gold: 1n, stacks: [{ itemId: "health-potion", quantity: 1n }] }))).not.toThrow();
    expect(() => valid(reward({ gold: 9_223_372_036_854_775_807n }))).not.toThrow();
  });

  test("recusa item inexistente, equipamento e pó de aprimoramento", () => {
    const stack = (itemId: string) => withQuests((quests) => { patch(quests, 0, { reward: { gold: 5n, stacks: [{ itemId, quantity: 1n }] } }); });
    expect(() => valid(stack("ghost-item"))).toThrow(/stacks\[0\]\.itemId: item fora do catálogo de inventário/);
    expect(() => valid(stack("apprentice-sword"))).toThrow(/stacks\[0\]\.itemId: a recompensa não pode conceder equipamento/);
    expect(() => valid(stack("enhancement-dust"))).toThrow(/stacks\[0\]\.itemId: o pó de aprimoramento não pode ser recompensa/);
    expect(() => valid(stack("Health Potion"))).toThrow(/stacks\[0\]\.itemId/);
    expect(() => valid(stack("health-potion"))).not.toThrow();
  });

  test("o pó é identificado pelas regras recebidas, não por um nome fixo", () => {
    expect(() => validateQuestCatalog(chain(), inventory, { ...rules, dustItemId: "pine-wood" })).toThrow(/o pó de aprimoramento/);
  });

  test("a validação não altera o catálogo nem o inventário", () => {
    const catalog = deepFreeze(chain());
    expect(() => validateQuestCatalog(catalog, deepFreeze({ ...inventory }), deepFreeze({ ...rules }))).not.toThrow();
    expect(firstQuest(catalog).id).toBe("first-steps");
  });
});

describe("imutabilidade e determinismo", () => {
  const input = () => facts({ characterCount: 2, highestCharacterLevel: 4, merchantSales: 1, locationVictories: { "green-fields": 2 }, craftedUnits: { "iron-ingot": 1 } });

  test("não altera catálogo, fatos nem claimedIds congelados", () => {
    const catalog = deepFreeze(chain());
    const frozenFacts = deepFreeze(input());
    const claimed = deepFreeze(["first-steps"]);
    expect(() => evaluateQuests(catalog, frozenFacts, claimed)).not.toThrow();
    const clones = [structuredClone(chain()), structuredClone(input()), ["first-steps"]] as const;
    evaluateQuests(catalog, frozenFacts, claimed);
    expect(catalog).toEqual(clones[0]);
    expect(frozenFacts).toEqual(clones[1]);
    expect(claimed).toEqual(clones[2]);
  });

  test("o catálogo fora de ordem não é reordenado no lugar", () => {
    const catalog = catalogOf([...chain().quests].reverse());
    const before = catalog.quests.map(({ id }) => id);
    evaluateQuests(catalog, input(), []);
    expect(catalog.quests.map(({ id }) => id)).toEqual(before);
  });

  test("mesma entrada, mesmo resultado, em objetos novos", () => {
    const first = evaluateQuests(chain(), input(), ["first-steps"]);
    const second = evaluateQuests(chain(), input(), ["first-steps"]);
    expect(second).toEqual(first);
    expect(second).not.toBe(first);
    expect(second[0]).not.toBe(first[0]);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  });
});
