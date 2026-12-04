import { describe, expect, test } from "vitest";
import {
  dungeonInventoryContent,
  experimentalInventoryCatalogs,
  experimentalInventoryContent,
  currentInventoryContent,
  gearInventoryContent,
  professionsContent,
  professionsInventoryContent,
} from "../packages/game-content/src/index.js";
import {
  minProfessionStepMs,
  professionExperienceForLevel,
  professionLevelForExperience,
  starterRecipeIds,
  unlockedRecipeIds,
  validateProfessionContent,
} from "../packages/game-engine/src/index.js";
import {
  type CraftingRecipeDefinition,
  type ProfessionContent,
  type ProfessionId,
  professionIds,
  professionKinds,
} from "../packages/game-types/src/index.js";

type Mutable<T> = {
  -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? Mutable<U>[] : T[K] extends object ? Mutable<T[K]> : T[K];
};

/** Cópia mutável do conteúdo para fabricar casos inválidos sem alterar o catálogo congelado. */
function mutate(change: (draft: Mutable<ProfessionContent>) => void): ProfessionContent {
  const draft = structuredClone(professionsContent) as Mutable<ProfessionContent>;
  change(draft);
  return draft;
}

function recipeOf(draft: Mutable<ProfessionContent>, id: string): Mutable<CraftingRecipeDefinition> {
  const recipe = draft.recipes.find((candidate) => candidate.id === id);
  if (recipe === undefined) throw new Error(`Receita ${id} ausente.`);
  return recipe;
}

function nodeOf(draft: Mutable<ProfessionContent>, id: string) {
  const node = draft.gatheringNodes.find((candidate) => candidate.id === id);
  if (node === undefined) throw new Error(`Nó ${id} ausente.`);
  return node;
}

const validate = (content: ProfessionContent) => validateProfessionContent(content, professionsInventoryContent);

describe("catálogo de inventário das profissões", () => {
  test("a versão 5 preserva as definições anteriores e continua entre os catálogos", () => {
    expect(professionsInventoryContent.version).toBe("inventory-0.1.0-experimental.5");
    expect(experimentalInventoryCatalogs).toContain(professionsInventoryContent);
    expect(experimentalInventoryCatalogs.at(-1)).toBe(currentInventoryContent);
    expect(new Set(experimentalInventoryCatalogs.map(({ version }) => version)).size).toBe(experimentalInventoryCatalogs.length);
    expect(professionsInventoryContent.equipment).toEqual(gearInventoryContent.equipment);
    expect(professionsInventoryContent.rarityBonusBps).toEqual(gearInventoryContent.rarityBonusBps);
    expect(professionsInventoryContent.stackIds.slice(0, gearInventoryContent.stackIds.length)).toEqual(gearInventoryContent.stackIds);
    expect(professionsInventoryContent.stackIds.length - gearInventoryContent.stackIds.length).toBe(12);
    expect(new Set(professionsInventoryContent.stackIds).size).toBe(professionsInventoryContent.stackIds.length);
  });

  test("as versões publicadas anteriores continuam intactas", () => {
    expect(gearInventoryContent.version).toBe("inventory-0.1.0-experimental.4");
    expect(gearInventoryContent.stackIds).toEqual(dungeonInventoryContent.stackIds);
    expect(experimentalInventoryContent.stackIds).toEqual(["boar-tusk", "minor-health-potion", "training-material", "wolf-pelt"]);
    expect(Object.isFrozen(professionsInventoryContent)).toBe(true);
  });
});

describe("conteúdo experimental de profissões", () => {
  test("é válido contra o catálogo de inventário e está congelado", () => {
    expect(professionsContent.version).toBe("professions-0.1.0-experimental.1");
    expect(professionsContent.inventoryVersion).toBe(professionsInventoryContent.version);
    expect(() => validate(professionsContent)).not.toThrow();
    expect(Object.isFrozen(professionsContent)).toBe(true);
    expect(Object.isFrozen(professionsContent.recipes[0])).toBe(true);
    expect(professionsContent.rules.activityLimitMs).toBe(43_200_000);
  });

  test("define as oito profissões com as categorias aprovadas", () => {
    expect(professionsContent.professions.map(({ id }) => id)).toEqual([...professionIds]);
    expect(professionsContent.professions.filter(({ kind }) => kind === "gathering").map(({ id }) => id)).toEqual([
      "mining", "woodcutting", "herbalism",
    ]);
    expect(professionsContent.professions.filter(({ kind }) => kind === "crafting")).toHaveLength(5);
    for (const node of professionsContent.gatheringNodes) expect(professionKinds[node.professionId]).toBe("gathering");
    for (const recipe of professionsContent.recipes) expect(professionKinds[recipe.professionId]).toBe("crafting");
  });

  test("cada profissão tem conteúdo e os requisitos de coleta independem do combate", () => {
    for (const id of professionIds) {
      const used = professionKinds[id] === "gathering"
        ? professionsContent.gatheringNodes.filter(({ professionId }) => professionId === id).length
        : professionsContent.recipes.filter(({ professionId }) => professionId === id).length;
      expect(used, id).toBeGreaterThan(0);
    }
    for (const node of professionsContent.gatheringNodes) {
      expect(Object.keys(node)).not.toContain("minimumCombatLevel");
      expect(node.locationId).toBe("green-fields");
    }
    expect(professionsContent.recipes.length).toBeGreaterThanOrEqual(10);
    expect(professionsContent.recipes.length).toBeLessThanOrEqual(14);
  });

  test("todo insumo tem origem: coleta, produto de receita ou drop de combate existente", () => {
    const combatDrops = ["boar-tusk", "wolf-pelt"];
    const sources = new Set<string>(combatDrops);
    for (const node of professionsContent.gatheringNodes) {
      sources.add(node.yield.itemId);
      if (node.bonusDrop !== undefined) sources.add(node.bonusDrop.itemId);
    }
    for (const { product } of professionsContent.recipes) if (product.kind === "stack") sources.add(product.itemId);
    for (const recipe of professionsContent.recipes) {
      for (const { itemId } of recipe.ingredients) expect(sources.has(itemId), `${recipe.id}: ${itemId}`).toBe(true);
    }
  });

  test("os produtos de equipamento reutilizam definições existentes com raridade fixa", () => {
    const produced = professionsContent.recipes.flatMap(({ product }) => (product.kind === "equipment" ? [product] : []));
    expect(produced.map(({ definitionId }) => definitionId)).toEqual([
      "iron-greaves", "wooden-shield", "hunter-bow", "linen-sandals", "leather-boots", "copper-ring", "boar-tusk-pendant",
    ]);
    for (const { definitionId } of produced) {
      expect(gearInventoryContent.equipment.some(({ id }) => id === definitionId), definitionId).toBe(true);
    }
  });

  test("toda receita é inicial ou desbloqueada por nível, e as iniciais cobrem a conta nova", () => {
    for (const recipe of professionsContent.recipes) {
      expect(recipe.starter === true, recipe.id).toBe(recipe.unlockLevel === undefined);
      if (recipe.unlockLevel !== undefined) expect(recipe.unlockLevel).toBeLessThanOrEqual(recipe.minimumLevel);
    }
    const starters = starterRecipeIds(professionsContent);
    expect(starters).toEqual([
      "smelt-copper-ingot", "saw-pine-plank", "weave-linen-cloth", "cast-copper-ring", "brew-minor-health-potion",
    ]);
    // Níveis suficientes desbloqueiam o restante do catálogo, e nada é desbloqueado duas vezes.
    const all = new Set(starters);
    for (const professionId of professionIds) {
      for (const id of unlockedRecipeIds(professionsContent, professionId, 0, 1_000)) {
        expect(all.has(id)).toBe(false);
        all.add(id);
      }
    }
    expect(all.size).toBe(professionsContent.recipes.length);
  });

  test("a curva experimental fixa os marcos de XP documentados", () => {
    const { experienceCurve } = professionsContent;
    expect(professionExperienceForLevel(5, experienceCurve)).toBe(750n);
    expect(professionExperienceForLevel(10, experienceCurve)).toBe(4_425n);
    expect(professionLevelForExperience(750n, experienceCurve)).toBe(5);
  });
});

describe("validação do conteúdo de profissões", () => {
  test("recusa versões de inventário incompatíveis e identificadores inválidos", () => {
    expect(() => validateProfessionContent(professionsContent, gearInventoryContent)).toThrow(/inventoryVersion/);
    expect(() => validate(mutate((draft) => { draft.version = "Versão Inválida"; }))).toThrow(/version/);
  });

  test("recusa IDs duplicados", () => {
    expect(() => validate(mutate((draft) => {
      const [first, second] = draft.recipes;
      if (first === undefined || second === undefined) throw new Error("Receitas ausentes.");
      second.id = first.id;
    }))).toThrow(/recipes\[1\]\.id: ID duplicado/);
    expect(() => validate(mutate((draft) => {
      const [first, second] = draft.gatheringNodes;
      if (first === undefined || second === undefined) throw new Error("Nós ausentes.");
      second.id = first.id;
    }))).toThrow(/gatheringNodes\[1\]\.id: ID duplicado/);
    expect(() => validate(mutate((draft) => {
      const [first, second] = draft.professions;
      if (first === undefined || second === undefined) throw new Error("Profissões ausentes.");
      second.id = first.id;
    }))).toThrow(/professions\[1\]\.id: profissão duplicada/);
  });

  test("recusa profissões inexistentes, ausentes ou de categoria incompatível", () => {
    const unknown = "fishing" as unknown as ProfessionId;
    expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:copper-vein").professionId = unknown; })))
      .toThrow(/professionId: profissão inexistente/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").professionId = unknown; })))
      .toThrow(/professionId: profissão inexistente/);
    expect(() => validate(mutate((draft) => { draft.professions.pop(); }))).toThrow(/esperadas as oito profissões/);
    expect(() => validate(mutate((draft) => {
      const profession = draft.professions[0];
      if (profession === undefined) throw new Error("Profissão ausente.");
      profession.id = unknown;
    }))).toThrow(/professions\[0\]\.id: profissão inexistente/);
    expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:copper-vein").professionId = "alchemy"; })))
      .toThrow(/nó exige profissão de coleta/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").professionId = "mining"; })))
      .toThrow(/receita exige profissão de produção/);
    expect(() => validate(mutate((draft) => {
      const profession = draft.professions[0];
      if (profession === undefined) throw new Error("Profissão ausente.");
      profession.kind = "crafting";
    }))).toThrow(/categoria incompatível/);
  });

  test("recusa itens fora do catálogo de inventário", () => {
    const missing = "unknown-item";
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").ingredients[0] = { itemId: missing, quantity: 1 }; })))
      .toThrow(/ingredients\[0\]\.itemId: item fora do catálogo/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").product = { kind: "stack", itemId: missing, quantity: 1 }; })))
      .toThrow(/product\.itemId: item fora do catálogo/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "cast-copper-ring").product = { kind: "equipment", definitionId: missing, rarity: "common" }; })))
      .toThrow(/product\.definitionId: equipamento fora do catálogo/);
    expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:copper-vein").yield = { itemId: missing, quantity: 1 }; })))
      .toThrow(/yield\.itemId: item fora do catálogo/);
    expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:iron-outcrop").bonusDrop = { itemId: missing, quantity: 1, chanceBps: 100 }; })))
      .toThrow(/bonusDrop\.itemId: item fora do catálogo/);
    // Equipamento não é item empilhável, nem o contrário.
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").product = { kind: "stack", itemId: "copper-ring", quantity: 1 }; })))
      .toThrow(/product\.itemId: item fora do catálogo/);
  });

  test("recusa quantidades e durações inválidas", () => {
    for (const quantity of [0, -1, 1.5, Number.NaN]) {
      expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").ingredients[0] = { itemId: "copper-ore", quantity }; })), `ingrediente ${quantity}`)
        .toThrow(/ingredients\[0\]\.quantity/);
      expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").product = { kind: "stack", itemId: "copper-ingot", quantity }; })), `produto ${quantity}`)
        .toThrow(/product\.quantity/);
      expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:copper-vein").yield = { itemId: "copper-ore", quantity }; })), `coleta ${quantity}`)
        .toThrow(/yield\.quantity/);
    }
    for (const durationMs of [0, -1, minProfessionStepMs - 1, 1.5]) {
      expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").durationMs = durationMs; })), `receita ${durationMs}`)
        .toThrow(/durationMs/);
      expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:copper-vein").cycleMs = durationMs; })), `ciclo ${durationMs}`)
        .toThrow(/cycleMs/);
    }
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").experience = -1; }))).toThrow(/experience/);
    expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:copper-vein").experiencePerCycle = -1; }))).toThrow(/experiencePerCycle/);
    expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:copper-vein").minimumLevel = 0; }))).toThrow(/minimumLevel/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").minimumLevel = 0; }))).toThrow(/minimumLevel/);
    expect(() => validate(mutate((draft) => { draft.rules.activityLimitMs = 0; }))).toThrow(/activityLimitMs/);
    expect(() => validate(mutate((draft) => { draft.rules.maxQueueEntries = 0; }))).toThrow(/maxQueueEntries/);
  });

  test("recusa chance de drop secundário fora de 0 a 10.000 BPS e ouro inválido", () => {
    for (const chanceBps of [-1, 10_001, 0.5]) {
      expect(() => validate(mutate((draft) => { nodeOf(draft, "green-fields:iron-outcrop").bonusDrop = { itemId: "iron-ore", quantity: 1, chanceBps }; })))
        .toThrow(/chanceBps/);
    }
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").goldCost = -1n; }))).toThrow(/goldCost/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").goldCost = 9_223_372_036_854_775_808n; }))).toThrow(/goldCost/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").goldCost = 5 as unknown as bigint; }))).toThrow(/goldCost/);
  });

  test("exige exatamente um entre starter e unlockLevel", () => {
    expect(() => validate(mutate((draft) => { delete recipeOf(draft, "smelt-copper-ingot").starter; })))
      .toThrow(/exatamente um entre starter e unlockLevel/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").unlockLevel = 2; })))
      .toThrow(/exatamente um entre starter e unlockLevel/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-iron-ingot").unlockLevel = 0; }))).toThrow(/unlockLevel/);
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-iron-ingot").unlockLevel = 2.5; }))).toThrow(/unlockLevel/);
  });

  test("recusa receitas sem ingredientes, com ingrediente repetido ou raridade desconhecida", () => {
    expect(() => validate(mutate((draft) => { recipeOf(draft, "smelt-copper-ingot").ingredients = []; }))).toThrow(/ingredients: lista vazia/);
    expect(() => validate(mutate((draft) => {
      recipeOf(draft, "craft-wooden-shield").ingredients = [{ itemId: "pine-plank", quantity: 1 }, { itemId: "pine-plank", quantity: 2 }];
    }))).toThrow(/ingrediente repetido/);
    expect(() => validate(mutate((draft) => {
      recipeOf(draft, "cast-copper-ring").product = { kind: "equipment", definitionId: "copper-ring", rarity: "mythic" as "common" };
    }))).toThrow(/rarity/);
  });

  test("recusa curvas de XP inválidas", () => {
    for (const coefficients of [[], [5], [0, 0], [1, -1], [1, 1.5], [1, 1, 1, 1, 1]]) {
      expect(() => validate(mutate((draft) => { draft.experienceCurve = { kind: "polynomial", coefficients }; })), JSON.stringify(coefficients))
        .toThrow(/experienceCurve/);
    }
    expect(() => validate(mutate((draft) => { draft.experienceCurve = { kind: "exponential" as "polynomial", coefficients: [1, 1] }; })))
      .toThrow(/experienceCurve\.kind/);
  });

  test("recusa ciclos de dependência entre receitas, diretos e indiretos", () => {
    // Direto: o produto é insumo da própria receita.
    expect(() => validate(mutate((draft) => {
      recipeOf(draft, "smelt-copper-ingot").ingredients = [{ itemId: "copper-ingot", quantity: 1 }];
    }))).toThrow(/ciclo de dependências em copper-ingot/);
    // Indireto: lingote de cobre depende de tábua, que depende de lingote de cobre.
    expect(() => validate(mutate((draft) => {
      recipeOf(draft, "smelt-copper-ingot").ingredients = [{ itemId: "pine-plank", quantity: 1 }];
      recipeOf(draft, "saw-pine-plank").ingredients = [{ itemId: "copper-ingot", quantity: 1 }];
    }))).toThrow(/ciclo de dependências/);
  });
});
