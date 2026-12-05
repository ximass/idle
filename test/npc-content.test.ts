import { describe, expect, test } from "vitest";
import {
  classGearInventoryContent, classGearProfessionsContent, enhancementInventoryContent, enhancementRules, experimentalInventoryCatalogs,
  npcCatalog, npcProfessionsContent, professionsContent, currentInventoryContent,
} from "../packages/game-content/src/index.js";
import {
  equipmentTierIndex, npcEquipmentPurchasePrice, starterRecipeIds, unlockedRecipeIds, validateNpcCatalog, validateProfessionContent,
} from "../packages/game-engine/src/index.js";
import {
  type CraftingRecipeDefinition, equipmentRarities, type NpcCatalog, type ProfessionContent, professionIds,
} from "../packages/game-types/src/index.js";

type Mutable<T> = {
  -readonly [K in keyof T]: T[K] extends readonly (infer U)[] ? Mutable<U>[] : T[K] extends object ? Mutable<T[K]> : T[K];
};

function mutateCatalog(change: (draft: Mutable<NpcCatalog>) => void): NpcCatalog {
  const draft = structuredClone(npcCatalog) as Mutable<NpcCatalog>;
  change(draft);
  return draft;
}

function mutateProfessions(change: (draft: Mutable<ProfessionContent>) => void): ProfessionContent {
  const draft = structuredClone(npcProfessionsContent) as Mutable<ProfessionContent>;
  change(draft);
  return draft;
}

/** Troca os preços de compra de todos os patamares por uma tabela crescente com a raridade a partir de `common`. */
function commonEquipmentPrice(draft: Mutable<NpcCatalog>, common: bigint): void {
  for (const tier of draft.merchant.equipmentPurchases) {
    tier.priceGold = { common, uncommon: common + 1n, rare: common + 2n, epic: common + 3n, legendary: common + 4n };
  }
}

const validate = (catalog: NpcCatalog, professions: ProfessionContent = npcProfessionsContent) =>
  validateNpcCatalog(catalog, enhancementInventoryContent, professions, enhancementRules);

function price(prices: readonly { itemId: string; priceGold: bigint }[], itemId: string): bigint {
  const found = prices.find((entry) => entry.itemId === itemId);
  if (found === undefined) throw new Error(`Preço ausente: ${itemId}.`);
  return found.priceGold;
}

function recipeById(content: ProfessionContent, id: string): CraftingRecipeDefinition {
  const recipe = content.recipes.find((candidate) => candidate.id === id);
  if (recipe === undefined) throw new Error(`Receita ausente: ${id}.`);
  return recipe;
}

describe("catálogo de inventário inventory-0.1.0-experimental.7", () => {
  test("continua entre os catálogos (o .8 da M4.06.d é o atual) e preserva as definições anteriores além das armas iniciais", () => {
    expect(enhancementInventoryContent.version).toBe("inventory-0.1.0-experimental.7");
    expect(currentInventoryContent).not.toBe(enhancementInventoryContent);
    expect(experimentalInventoryCatalogs.at(-2)).toBe(enhancementInventoryContent);
    expect(experimentalInventoryCatalogs).toContain(classGearInventoryContent);
    expect(new Set(experimentalInventoryCatalogs.map(({ version }) => version)).size).toBe(experimentalInventoryCatalogs.length);
    expect(enhancementInventoryContent.stackIds).toEqual([...classGearInventoryContent.stackIds, "enhancement-dust"]);
    expect(enhancementInventoryContent.rarityBonusBps).toEqual(classGearInventoryContent.rarityBonusBps);
    expect(enhancementInventoryContent.rarityRounding).toBe("nearest");
    expect(enhancementInventoryContent.equipment).toHaveLength(classGearInventoryContent.equipment.length);
    const starters = new Set(["training-sword", "training-bow", "training-dagger", "initiate-mace", "acolyte-mace", "apprentice-staff"]);
    for (const previous of classGearInventoryContent.equipment) {
      const current = enhancementInventoryContent.equipment.find(({ id }) => id === previous.id);
      if (starters.has(previous.id)) {
        expect(current, previous.id).toMatchObject({ ...previous, modifiers: [{ kind: "flat" }] });
      } else {
        expect(current, previous.id).toEqual(previous);
      }
    }
    expect(Object.isFrozen(enhancementInventoryContent)).toBe(true);
  });

  test("o ataque das armas iniciais é pequeno e fica abaixo do das armas de patamar 2", () => {
    const attackOf = (id: string) => {
      const modifier = enhancementInventoryContent.equipment.find((item) => item.id === id)?.modifiers?.[0];
      return modifier?.kind === "flat" ? modifier.amount : Number.NaN;
    };
    for (const id of ["training-sword", "training-bow", "training-dagger", "initiate-mace", "acolyte-mace", "apprentice-staff"]) {
      expect(attackOf(id), id).toBe(3);
    }
    expect(enhancementInventoryContent.equipment.find(({ id }) => id === "apprentice-staff")?.modifiers).toEqual([
      { kind: "flat", stat: "magicAttack", amount: 3 },
    ]);
    expect(attackOf("iron-axe")).toBe(4);
  });

  test("as versões históricas continuam inalteradas", () => {
    expect(classGearInventoryContent.version).toBe("inventory-0.1.0-experimental.6");
    expect(classGearInventoryContent.stackIds).not.toContain("enhancement-dust");
    expect(classGearInventoryContent.equipment.find(({ id }) => id === "training-sword")?.modifiers).toBeUndefined();
    expect(classGearProfessionsContent.version).toBe("professions-0.1.0-experimental.2");
    expect(classGearProfessionsContent.inventoryVersion).toBe("inventory-0.1.0-experimental.6");
    expect(classGearProfessionsContent.recipes.some(({ origin }) => origin !== undefined)).toBe(false);
    expect(professionsContent.version).toBe("professions-0.1.0-experimental.1");
  });
});

describe("conteúdo de profissões professions-0.1.0-experimental.3", () => {
  test("é válido contra o catálogo .7, mantém as receitas anteriores e acrescenta receitas de NPC", () => {
    expect(npcProfessionsContent.version).toBe("professions-0.1.0-experimental.3");
    expect(npcProfessionsContent.inventoryVersion).toBe(enhancementInventoryContent.version);
    expect(() => validateProfessionContent(npcProfessionsContent, enhancementInventoryContent)).not.toThrow();
    expect(npcProfessionsContent.recipes.slice(0, classGearProfessionsContent.recipes.length)).toEqual(classGearProfessionsContent.recipes);
    expect(npcProfessionsContent.gatheringNodes).toEqual(classGearProfessionsContent.gatheringNodes);
    expect(npcProfessionsContent.professions.map(({ id }) => id)).toEqual([...professionIds]);
    expect(Object.isFrozen(npcProfessionsContent)).toBe(true);
  });

  test("tem de duas a quatro receitas exclusivas de NPC, só com produtos e insumos existentes", () => {
    const added = npcProfessionsContent.recipes.slice(classGearProfessionsContent.recipes.length);
    expect(added.map(({ id }) => id)).toEqual(["forge-iron-cap", "forge-chainmail-leggings", "sew-linen-hood", "sew-leather-trousers"]);
    expect(added.length).toBeGreaterThanOrEqual(2);
    expect(added.length).toBeLessThanOrEqual(4);
    const stackIds = new Set(classGearInventoryContent.stackIds);
    const equipmentIds = new Set(classGearInventoryContent.equipment.map(({ id }) => id));
    for (const recipe of added) {
      expect(recipe.origin, recipe.id).toBe("npc");
      expect(recipe.starter, recipe.id).toBeUndefined();
      expect(recipe.unlockLevel, recipe.id).toBeUndefined();
      expect(recipe.product.kind, recipe.id).toBe("equipment");
      if (recipe.product.kind === "equipment") expect(equipmentIds.has(recipe.product.definitionId), recipe.id).toBe(true);
      for (const { itemId } of recipe.ingredients) expect(stackIds.has(itemId), `${recipe.id}: ${itemId}`).toBe(true);
    }
    expect(npcProfessionsContent.recipes.filter(({ origin }) => origin === "npc")).toEqual(added);
    // Nenhum produto de receita de NPC já era fabricado por outra receita.
    const previousProducts = new Set(classGearProfessionsContent.recipes.flatMap(({ product }) => (product.kind === "equipment" ? [product.definitionId] : [])));
    for (const recipe of added) {
      if (recipe.product.kind === "equipment") expect(previousProducts.has(recipe.product.definitionId), recipe.id).toBe(false);
    }
  });

  test("receitas de NPC não são iniciais nem liberadas por nível", () => {
    const npcIds = npcProfessionsContent.recipes.filter(({ origin }) => origin === "npc").map(({ id }) => id);
    expect(starterRecipeIds(npcProfessionsContent)).toEqual(starterRecipeIds(classGearProfessionsContent));
    for (const professionId of professionIds) {
      for (const id of unlockedRecipeIds(npcProfessionsContent, professionId, 0, 1_000)) expect(npcIds).not.toContain(id);
    }
    expect(npcIds).toHaveLength(4);
  });

  test("a validação recusa origem inválida e combinações com starter ou unlockLevel", () => {
    const validateRecipes = (content: ProfessionContent) => validateProfessionContent(content, enhancementInventoryContent);
    expect(() => validateRecipes(mutateProfessions((draft) => { const recipe = draft.recipes.find(({ id }) => id === "sew-linen-hood"); if (recipe) recipe.unlockLevel = 3; })))
      .toThrow(/receita de NPC não pode ser starter nem ter unlockLevel/);
    expect(() => validateRecipes(mutateProfessions((draft) => { const recipe = draft.recipes.find(({ id }) => id === "sew-linen-hood"); if (recipe) recipe.starter = true; })))
      .toThrow(/receita de NPC não pode ser starter nem ter unlockLevel/);
    expect(() => validateRecipes(mutateProfessions((draft) => { const recipe = draft.recipes.find(({ id }) => id === "sew-linen-hood"); if (recipe) (recipe as { origin?: string }).origin = "market"; })))
      .toThrow(/origem desconhecida/);
    expect(() => validateRecipes(mutateProfessions((draft) => { const recipe = draft.recipes.find(({ id }) => id === "sew-linen-hood"); if (recipe) delete recipe.origin; })))
      .toThrow(/exatamente um entre starter e unlockLevel/);
  });
});

describe("catálogo de NPCs npc-0.1.0-experimental.1", () => {
  test("é válido contra o inventário .7, as profissões .3 e as regras de aprimoramento", () => {
    expect(() => validate(npcCatalog)).not.toThrow();
    expect(npcCatalog.version).toBe("npc-0.1.0-experimental.1");
    expect(npcCatalog.inventoryVersion).toBe(enhancementInventoryContent.version);
    expect(npcCatalog.professionsVersion).toBe(npcProfessionsContent.version);
    expect(Object.isFrozen(npcCatalog)).toBe(true);
    expect(Object.isFrozen(npcCatalog.merchant.equipmentPurchases[0]?.priceGold)).toBe(true);
  });

  test("o Mercador vende poção e materiais básicos e nunca vende nem compra o pó", () => {
    const sold = npcCatalog.merchant.sells.map(({ itemId }) => itemId);
    expect(sold).toContain("minor-health-potion");
    for (const itemId of ["copper-ore", "pine-log", "silverleaf"]) expect(sold, itemId).toContain(itemId);
    expect(sold).not.toContain("enhancement-dust");
    expect(npcCatalog.merchant.stackPurchases.map(({ itemId }) => itemId)).not.toContain("enhancement-dust");
    for (const { itemId } of [...npcCatalog.merchant.sells, ...npcCatalog.merchant.stackPurchases]) {
      expect(enhancementInventoryContent.stackIds, itemId).toContain(itemId);
    }
  });

  test("preço de compra pelo NPC é menor que o de venda para todo item negociado nos dois sentidos", () => {
    const both = npcCatalog.merchant.sells.filter(({ itemId }) => npcCatalog.merchant.stackPurchases.some((entry) => entry.itemId === itemId));
    expect(both.length).toBeGreaterThan(0);
    for (const { itemId, priceGold } of both) {
      expect(price(npcCatalog.merchant.stackPurchases, itemId), itemId).toBeLessThan(priceGold);
    }
  });

  test("o preço de compra de equipamentos cresce com a raridade e com o patamar, sem considerar o aprimoramento", () => {
    const tiers = npcCatalog.merchant.equipmentPurchases;
    expect(tiers.map(({ minimumLevel }) => minimumLevel)).toEqual(enhancementRules.tiers.map(({ minimumLevel }) => minimumLevel));
    for (const tier of tiers) {
      let previous = 0n;
      for (const rarity of equipmentRarities) {
        expect(tier.priceGold[rarity], `${tier.minimumLevel} ${rarity}`).toBeGreaterThan(previous);
        previous = tier.priceGold[rarity];
      }
    }
    expect(tiers.map(({ priceGold }) => priceGold.common)).toEqual([6n, 18n, 36n]);
    expect(tiers.map(({ priceGold }) => priceGold.legendary)).toEqual([250n, 750n, 1_500n]);
    for (let index = 1; index < tiers.length; index += 1) {
      for (const rarity of equipmentRarities) {
        expect(tiers[index]?.priceGold[rarity] ?? 0n).toBeGreaterThanOrEqual(tiers[index - 1]?.priceGold[rarity] ?? 0n);
      }
    }
    // O preço usa o nível mínimo da definição e a raridade da instância.
    expect(npcEquipmentPurchasePrice(npcCatalog, 3, "common")).toBe(6n);
    expect(npcEquipmentPurchasePrice(npcCatalog, 6, "uncommon")).toBe(45n);
    expect(npcEquipmentPurchasePrice(npcCatalog, 10, "epic")).toBe(600n);
    expect(npcEquipmentPurchasePrice(npcCatalog, 40, "legendary")).toBe(1_500n);
    expect(() => npcEquipmentPurchasePrice(npcCatalog, 0, "common")).toThrow(/itemMinimumLevel/);
    for (const item of enhancementInventoryContent.equipment) {
      expect(npcEquipmentPurchasePrice(npcCatalog, item.minimumLevel, "common"), item.id).toBeGreaterThan(0n);
      expect(equipmentTierIndex(tiers, item.minimumLevel)).toBeGreaterThanOrEqual(0);
    }
  });

  test("o vendedor de receitas oferece exatamente as receitas de origem npc, com preço positivo", () => {
    const offered = npcCatalog.recipeVendor.offers.map(({ recipeId }) => recipeId).toSorted();
    const npcRecipes = npcProfessionsContent.recipes.filter(({ origin }) => origin === "npc").map(({ id }) => id).toSorted();
    expect(offered).toEqual(npcRecipes);
    for (const { priceGold } of npcCatalog.recipeVendor.offers) expect(priceGold).toBeGreaterThan(0n);
    // Receitas iniciais ou liberadas por nível não são vendidas: a compra só serve às receitas exclusivas.
    for (const { recipeId } of npcCatalog.recipeVendor.offers) {
      const recipe = recipeById(npcProfessionsContent, recipeId);
      expect(recipe.starter ?? recipe.unlockLevel).toBeUndefined();
    }
  });

  test("anti-arbitragem: comprar insumos do NPC, fabricar e revender nunca dá lucro nas receitas atuais", () => {
    const sells = new Map(npcCatalog.merchant.sells.map(({ itemId, priceGold }) => [itemId, priceGold]));
    const resale = (recipe: CraftingRecipeDefinition): bigint | undefined => {
      const { product } = recipe;
      if (product.kind === "stack") {
        const unit = npcCatalog.merchant.stackPurchases.find(({ itemId }) => itemId === product.itemId)?.priceGold;
        return unit === undefined ? undefined : unit * BigInt(product.quantity);
      }
      const { definitionId, rarity } = product;
      const item = enhancementInventoryContent.equipment.find(({ id }) => id === definitionId);
      return item === undefined ? undefined : npcEquipmentPurchasePrice(npcCatalog, item.minimumLevel, rarity);
    };
    // Receitas cujos insumos o Mercador vende diretamente: custo exato dos insumos mais o ouro da receita.
    const direct = npcProfessionsContent.recipes.filter((recipe) => recipe.ingredients.every(({ itemId }) => sells.has(itemId)));
    expect(direct.map(({ id }) => id)).toEqual(["smelt-copper-ingot", "saw-pine-plank", "weave-linen-cloth", "brew-minor-health-potion"]);
    for (const recipe of direct) {
      const cost = recipe.ingredients.reduce((sum, { itemId, quantity }) => sum + (sells.get(itemId) ?? 0n) * BigInt(quantity), recipe.goldCost);
      const value = resale(recipe);
      if (value !== undefined) expect(value, recipe.id).toBeLessThanOrEqual(cost);
    }
    // O Mercador não compra poção: a alquimia de poção não gera ciclo de ouro.
    expect(npcCatalog.merchant.stackPurchases.some(({ itemId }) => itemId === "minor-health-potion")).toBe(false);
  });

  test("toda fabricação encadeada a partir de compras do NPC também fica sem lucro", () => {
    // O anel de cobre e as sandálias de linho usam refinos que o NPC não vende, mas que se fabricam de materiais vendidos.
    const unitCost = (itemId: string): bigint => {
      const sold = npcCatalog.merchant.sells.find((entry) => entry.itemId === itemId);
      if (sold !== undefined) return sold.priceGold;
      for (const recipe of npcProfessionsContent.recipes) {
        const { product } = recipe;
        if (product.kind !== "stack" || product.itemId !== itemId) continue;
        const total = recipe.ingredients.reduce((sum, { itemId: input, quantity }) => sum + unitCost(input) * BigInt(quantity), recipe.goldCost);
        return total / BigInt(product.quantity);
      }
      throw new Error(`Sem como obter ${itemId}.`);
    };
    const ring = recipeById(npcProfessionsContent, "cast-copper-ring");
    const ringCost = ring.ingredients.reduce((sum, { itemId, quantity }) => sum + unitCost(itemId) * BigInt(quantity), ring.goldCost);
    expect(ringCost).toBe(34n);
    expect(npcEquipmentPurchasePrice(npcCatalog, 3, "common")).toBeLessThan(ringCost);
    const hood = recipeById(npcProfessionsContent, "sew-linen-hood");
    const hoodCost = hood.ingredients.reduce((sum, { itemId, quantity }) => sum + unitCost(itemId) * BigInt(quantity), hood.goldCost);
    expect(hoodCost).toBe(35n);
    expect(npcEquipmentPurchasePrice(npcCatalog, 3, "common")).toBeLessThan(hoodCost);
  });
});

describe("validação do catálogo de NPCs", () => {
  test("recusa versões incompatíveis de inventário, profissões e regras", () => {
    expect(() => validate(mutateCatalog((draft) => { draft.inventoryVersion = "inventory-x"; }))).toThrow(/inventoryVersion/);
    expect(() => validate(mutateCatalog((draft) => { draft.professionsVersion = "professions-x"; }))).toThrow(/professionsVersion/);
    expect(() => validate(mutateCatalog((draft) => { draft.version = "Versão Inválida"; }))).toThrow(/version/);
    expect(() => validateNpcCatalog(npcCatalog, enhancementInventoryContent, classGearProfessionsContent, enhancementRules)).toThrow(/professionsVersion/);
    expect(() => validateNpcCatalog(npcCatalog, enhancementInventoryContent, npcProfessionsContent, { ...enhancementRules, inventoryVersion: "inventory-x" }))
      .toThrow(/enhancementRules/);
  });

  test("recusa itens inexistentes, repetidos e preços inválidos", () => {
    expect(() => validate(mutateCatalog((draft) => { draft.merchant.sells.push({ itemId: "unknown-item", priceGold: 5n }); })))
      .toThrow(/sells\[5\]\.itemId: item fora do catálogo/);
    expect(() => validate(mutateCatalog((draft) => { draft.merchant.stackPurchases.push({ itemId: "copper-ore", priceGold: 1n }); })))
      .toThrow(/item repetido/);
    // Equipamento não é item empilhável.
    expect(() => validate(mutateCatalog((draft) => { draft.merchant.sells.push({ itemId: "copper-ring", priceGold: 50n }); })))
      .toThrow(/item fora do catálogo/);
    for (const priceGold of [0n, -1n, 9_223_372_036_854_775_808n, 5 as unknown as bigint]) {
      expect(() => validate(mutateCatalog((draft) => { const entry = draft.merchant.sells[0]; if (entry) entry.priceGold = priceGold; })), `preço ${String(priceGold)}`)
        .toThrow(/priceGold/);
    }
  });

  test("recusa vender ou comprar o pó de aprimoramento", () => {
    expect(() => validate(mutateCatalog((draft) => { draft.merchant.sells.push({ itemId: "enhancement-dust", priceGold: 100n }); })))
      .toThrow(/o pó de aprimoramento não é negociado com NPCs/);
    expect(() => validate(mutateCatalog((draft) => { draft.merchant.stackPurchases.push({ itemId: "enhancement-dust", priceGold: 1n }); })))
      .toThrow(/o pó de aprimoramento não é negociado com NPCs/);
  });

  test("recusa compra pelo NPC maior ou igual à venda", () => {
    for (const buy of [4n, 5n, 400n]) {
      expect(() => validate(mutateCatalog((draft) => {
        const entry = draft.merchant.stackPurchases.find(({ itemId }) => itemId === "copper-ore");
        if (entry) entry.priceGold = buy;
      })), `compra ${buy}`).toThrow(/o preço de compra pelo NPC \(\d+\) precisa ser menor que o de venda \(4\)/);
    }
    expect(() => validate(mutateCatalog((draft) => {
      const entry = draft.merchant.stackPurchases.find(({ itemId }) => itemId === "copper-ore");
      if (entry) entry.priceGold = 3n;
    }))).not.toThrow();
  });

  test("recusa preço de equipamento que não cresce com a raridade ou com o patamar", () => {
    expect(() => validate(mutateCatalog((draft) => { const tier = draft.merchant.equipmentPurchases[0]; if (tier) tier.priceGold.uncommon = 6n; })))
      .toThrow(/o preço precisa crescer com a raridade/);
    expect(() => validate(mutateCatalog((draft) => { const tier = draft.merchant.equipmentPurchases[1]; if (tier) tier.priceGold.legendary = 100n; })))
      .toThrow(/o preço precisa crescer com a raridade|o preço não pode diminuir com o patamar/);
    expect(() => validate(mutateCatalog((draft) => { const tier = draft.merchant.equipmentPurchases[2]; if (tier) tier.priceGold.common = 7n; })))
      .toThrow(/o preço não pode diminuir com o patamar/);
    expect(() => validate(mutateCatalog((draft) => { const tier = draft.merchant.equipmentPurchases[0]; if (tier) tier.priceGold.rare = 0n; })))
      .toThrow(/priceGold\.rare/);
    expect(() => validate(mutateCatalog((draft) => { const tier = draft.merchant.equipmentPurchases[0]; if (tier) delete (tier.priceGold as Partial<typeof tier.priceGold>).epic; })))
      .toThrow(/priceGold\.epic/);
    expect(() => validate(mutateCatalog((draft) => { draft.merchant.equipmentPurchases = []; }))).toThrow(/equipmentPurchases/);
    expect(() => validate(mutateCatalog((draft) => { const tier = draft.merchant.equipmentPurchases[0]; if (tier) tier.minimumLevel = 2; })))
      .toThrow(/o primeiro patamar começa no nível 1/);
  });

  test("recusa ofertas de receitas inexistentes, que não são de NPC, repetidas ou ausentes", () => {
    expect(() => validate(mutateCatalog((draft) => { draft.recipeVendor.offers.push({ recipeId: "unknown-recipe", priceGold: 10n }); })))
      .toThrow(/esperada receita de origem npc/);
    expect(() => validate(mutateCatalog((draft) => { draft.recipeVendor.offers.push({ recipeId: "smelt-iron-ingot", priceGold: 10n }); })))
      .toThrow(/esperada receita de origem npc/);
    expect(() => validate(mutateCatalog((draft) => { draft.recipeVendor.offers.push({ recipeId: "sew-linen-hood", priceGold: 10n }); })))
      .toThrow(/receita repetida/);
    expect(() => validate(mutateCatalog((draft) => { draft.recipeVendor.offers.pop(); }))).toThrow(/não tem oferta/);
    for (const priceGold of [0n, -5n, 7 as unknown as bigint]) {
      expect(() => validate(mutateCatalog((draft) => { const offer = draft.recipeVendor.offers[0]; if (offer) offer.priceGold = priceGold; })), `preço ${String(priceGold)}`)
        .toThrow(/priceGold/);
    }
  });

  test("recusa arbitragem: receita cujo produto rende ao NPC mais que os insumos comprados do NPC mais o ouro", () => {
    // Direto: o lingote de cobre custa 12 em minério vendido pelo NPC; revendê-lo a 13 dá lucro.
    expect(() => validate(mutateCatalog((draft) => {
      const entry = draft.merchant.stackPurchases.find(({ itemId }) => itemId === "copper-ingot");
      if (entry) entry.priceGold = 13n;
    }))).toThrow(/arbitragem: a revenda de smelt-copper-ingot ao Mercador \(13\) excede os insumos comprados do NPC mais o ouro da receita \(12\)/);
    // No limite exato, o lucro é zero e a validação aceita.
    expect(() => validate(mutateCatalog((draft) => {
      const entry = draft.merchant.stackPurchases.find(({ itemId }) => itemId === "copper-ingot");
      if (entry) entry.priceGold = 12n;
    }))).not.toThrow();
    // Equipamento: as sandálias de linho (patamar 1, Comum) custam 3 tecidos (27) mais 10 de ouro, ou 37; o anel de cobre custa 34.
    expect(() => validate(mutateCatalog((draft) => { commonEquipmentPrice(draft, 38n); })))
      .toThrow(/arbitragem: a revenda de sew-linen-sandals/);
    expect(() => validate(mutateCatalog((draft) => { commonEquipmentPrice(draft, 35n); })))
      .toThrow(/arbitragem: a revenda de cast-copper-ring/);
    expect(() => validate(mutateCatalog((draft) => { commonEquipmentPrice(draft, 34n); }))).not.toThrow();
  });

  test("recusa arbitragem encadeada: um refino intermediário comprado caro demais", () => {
    // O tecido de linho se fabrica de fibra vendida (3 x 3 = 9). Comprar a 10 faz fabricar os capuzes e as sandálias valerem como lucro de refino.
    expect(() => validate(mutateCatalog((draft) => {
      const entry = draft.merchant.stackPurchases.find(({ itemId }) => itemId === "linen-cloth");
      if (entry) entry.priceGold = 10n;
    }))).toThrow(/arbitragem: a revenda de weave-linen-cloth/);
  });

  test("recusa arbitragem em receitas que rendem várias unidades: a sobra do lote conta e o ciclo se repete até consumi-la", () => {
    // R1: 4 minérios (vendidos a 4, ou 16) rendem 2 lingotes de cobre. R2: 1 lingote de cobre rende 1 lingote de ferro.
    // O NPC compra o lingote de ferro a 15 e o de cobre a 4. Cobrar o lote inteiro (16) por um lingote esconderia o lucro:
    // repetir R1 uma vez e R2 duas vezes custa 16 e rende 30. O custo amortizado do lingote é 8.
    const batch: CraftingRecipeDefinition = {
      id: "smelt-copper-batch", professionId: "blacksmithing", minimumLevel: 1, starter: true, durationMs: 20_000,
      ingredients: [{ itemId: "copper-ore", quantity: 4 }], goldCost: 0n, experience: 5,
      product: { kind: "stack", itemId: "copper-ingot", quantity: 2 },
    };
    const upgrade: CraftingRecipeDefinition = {
      id: "upgrade-copper-to-iron", professionId: "blacksmithing", minimumLevel: 1, starter: true, durationMs: 20_000,
      ingredients: [{ itemId: "copper-ingot", quantity: 1 }], goldCost: 0n, experience: 5,
      product: { kind: "stack", itemId: "iron-ingot", quantity: 1 },
    };
    const synthetic = (recipes: readonly CraftingRecipeDefinition[]): ProfessionContent => ({
      ...npcProfessionsContent, recipes: [...npcProfessionsContent.recipes.filter(({ origin }) => origin === "npc"), ...recipes],
    });
    const catalogAt = (iron: bigint) => mutateCatalog((draft) => {
      for (const entry of draft.merchant.stackPurchases) {
        if (entry.itemId === "iron-ingot") entry.priceGold = iron;
        if (entry.itemId === "copper-ingot") entry.priceGold = 4n;
      }
    });
    expect(price(catalogAt(15n).merchant.stackPurchases, "iron-ingot")).toBe(15n);
    expect(price(npcCatalog.merchant.sells, "copper-ore")).toBe(4n);

    expect(() => validate(catalogAt(15n), synthetic([batch, upgrade])))
      .toThrow(/arbitragem: a revenda de upgrade-copper-to-iron ao Mercador \(15\) excede os insumos comprados do NPC mais o ouro da receita \(8\)/);
    // A ordem das receitas no conteúdo não muda o resultado.
    expect(() => validate(catalogAt(15n), synthetic([upgrade, batch]))).toThrow(/arbitragem: a revenda de upgrade-copper-to-iron/);
    // No limite do custo amortizado (8) o lucro é zero e a validação aceita; um a mais, não.
    expect(() => validate(catalogAt(8n), synthetic([batch, upgrade]))).not.toThrow();
    expect(() => validate(catalogAt(9n), synthetic([batch, upgrade]))).toThrow(/\(9\) excede .* \(8\)/);
    // A própria receita de lote também é conferida por execução: 2 lingotes a 4 não superam os 16 dos minérios.
    expect(() => validate(catalogAt(15n), synthetic([batch]))).not.toThrow();
    // Custo fracionário: 3 minérios (12) rendem 2 lingotes (6 cada); 1 lingote de ferro a 7 supera os 6 amortizados.
    const triple: CraftingRecipeDefinition = { ...batch, id: "smelt-copper-triple", ingredients: [{ itemId: "copper-ore", quantity: 3 }] };
    expect(() => validate(catalogAt(7n), synthetic([triple, upgrade]))).toThrow(/\(7\) excede .* \(6\)/);
    expect(() => validate(catalogAt(6n), synthetic([triple, upgrade]))).not.toThrow();
    const fifth: CraftingRecipeDefinition = { ...batch, id: "smelt-copper-fifth", ingredients: [{ itemId: "copper-ore", quantity: 5 }] };
    expect(() => validate(catalogAt(11n), synthetic([fifth, upgrade]))).toThrow(/\(11\) excede .* \(10\)/);
    expect(() => validate(catalogAt(10n), synthetic([fifth, upgrade]))).not.toThrow();
    // Receita com várias unidades e ouro: o ouro entra uma vez por execução e é amortizado como os insumos (19 por 2 = 9,5).
    const priced: CraftingRecipeDefinition = { ...batch, id: "smelt-copper-priced", goldCost: 3n };
    expect(() => validate(catalogAt(10n), synthetic([priced, upgrade]))).toThrow(/\(10\) excede .* \(19\/2\)/);
    expect(() => validate(catalogAt(9n), synthetic([priced, upgrade]))).not.toThrow();
  });

  test("a validação não exige que insumos não vendidos pelo NPC tenham custo: receitas com materiais de coleta ficam livres", () => {
    // O ferro e o couro só vêm de coleta e de combate; revender esses refinos ao NPC não é arbitragem do NPC.
    expect(() => validate(mutateCatalog((draft) => {
      const entry = draft.merchant.stackPurchases.find(({ itemId }) => itemId === "iron-ingot");
      if (entry) entry.priceGold = 5_000n;
    }))).not.toThrow();
  });
});
