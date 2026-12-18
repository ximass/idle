import { currentContent } from "@medieval-rpg/game-content";
import { npcEquipmentPurchasePrice, quoteEnhancement, quoteRecycling } from "@medieval-rpg/game-engine";
import {
  BPS_SCALE, ENHANCEMENT_MAX_LEVEL, type EnhancementRules, type EquipmentRarity, equipmentRarities, type NpcCatalog,
  type ProfessionContent, type RecyclingRules,
} from "@medieval-rpg/game-types";

/**
 * Tabelas analíticas da M4.07.d, calculadas só do conteúdo vigente, sem sorteio: custo esperado do aprimoramento,
 * preço efetivo do pó e arbitragem do Mercador contra a fabricação. Os valores esperados são frações; os custos e
 * preços de conteúdo continuam inteiros.
 */

const hourMs = 3_600_000;
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;

export interface EconomyReferenceContent {
  readonly professions: ProfessionContent;
  readonly npc: NpcCatalog;
  readonly enhancement: EnhancementRules;
  readonly recycling: RecyclingRules;
  readonly equipment: readonly { readonly id: string; readonly minimumLevel: number; readonly slot: string }[];
}

const defaultContent: EconomyReferenceContent = {
  professions: currentContent.professions, npc: currentContent.npc, enhancement: currentContent.enhancement,
  recycling: currentContent.recycling, equipment: currentContent.inventory.equipment,
};

/**
 * Custo esperado de levar um item de +0 a cada nível, por patamar. A falha mantém o nível e cobra o custo (D-313), então
 * cada etapa é geométrica: o número esperado de tentativas é 1 / chance.
 */
export function enhancementExpectedCosts(rules: EnhancementRules) {
  return rules.tiers.map((tier, tierIndex) => {
    let gold = 0;
    let dust = 0;
    let attempts = 0;
    const levels = [];
    for (let level = 0; level < ENHANCEMENT_MAX_LEVEL; level += 1) {
      const quote = quoteEnhancement(rules, tier.minimumLevel, level);
      const expected = BPS_SCALE / quote.successBps;
      attempts += expected;
      gold += Number(quote.goldCost) * expected;
      dust += Number(quote.dustCost) * expected;
      levels.push({ targetLevel: quote.targetLevel, successBps: quote.successBps, attempts: round(attempts), gold: round(gold), dust: round(dust) });
    }
    return { tierIndex, minimumLevel: tier.minimumLevel, costMultiplier: tier.costMultiplier, levels };
  });
}

/**
 * Preço efetivo do pó (M4.02). Sem venda de insumos pelo Mercador (D-340), o pó custa o que se deixa de ganhar:
 * reciclar um equipamento em vez de vendê-lo ao Mercador. Para equipamento fabricado, há também o custo de produção:
 * os insumos pelo preço de compra do Mercador mais o ouro da receita.
 */
export function dustEffectivePrices(reference: EconomyReferenceContent = defaultContent) {
  const merchant = new Map(reference.npc.merchant.stackPurchases.map(({ itemId, priceGold }) => [itemId, priceGold]));
  const definitions = new Map(reference.equipment.map((item) => [item.id, item]));
  const dustOf = (minimumLevel: number, rarity: EquipmentRarity) => quoteRecycling(reference.recycling, [{
    id: "quote", slot: "main-hand", rarity, minimumLevel, enhancementLevel: 0, investedDust: 0n, equipped: false,
  }]).totalDust;
  const opportunity = reference.recycling.tiers.flatMap((tier, tierIndex) => equipmentRarities.map((rarity) => {
    const dust = dustOf(tier.minimumLevel, rarity);
    const price = npcEquipmentPurchasePrice(reference.npc, tier.minimumLevel, rarity);
    return { tierIndex, minimumLevel: tier.minimumLevel, rarity, dust: Number(dust), merchantPrice: Number(price), goldPerDust: round(Number(price) / Number(dust)) };
  }));
  const crafted = reference.professions.recipes.flatMap((recipe) => {
    const { product } = recipe;
    if (product.kind !== "equipment") return [];
    const definition = definitions.get(product.definitionId);
    if (definition === undefined) throw new Error(`Equipamento fora do catálogo: ${product.definitionId}`);
    const dust = Number(dustOf(definition.minimumLevel, product.rarity));
    const priced = recipe.ingredients.every(({ itemId }) => merchant.has(itemId));
    const inputs = recipe.ingredients.reduce((sum, { itemId, quantity }) => sum + Number(merchant.get(itemId) ?? 0n) * quantity, 0);
    return [{
      recipeId: recipe.id, definitionId: product.definitionId, rarity: product.rarity, dust,
      inputsAtMerchant: priced ? inputs : null, goldCost: Number(recipe.goldCost),
      productionGoldPerDust: priced ? round((inputs + Number(recipe.goldCost)) / dust) : null,
      sellInsteadGoldPerDust: round(Number(npcEquipmentPurchasePrice(reference.npc, definition.minimumLevel, product.rarity)) / dust),
    }];
  });
  return { opportunity, crafted };
}

/**
 * Tempo de personagem e ouro de receita para obter uma unidade de cada pilha pelas profissões: coleta pelo rendimento
 * esperado do nó (com o bônus pela chance) e fabricação somando os insumos. Itens que só caem em combate ficam de fora.
 * Escolhe a via de menor tempo quando há mais de uma.
 */
export function professionUnitCosts(professions: ProfessionContent) {
  const costs = new Map<string, { readonly ms: number; readonly gold: number; readonly minimumLevel: number }>();
  for (const node of professions.gatheringNodes) {
    const expected = node.yield.quantity + (node.bonusDrop !== undefined && node.bonusDrop.itemId === node.yield.itemId
      ? (node.bonusDrop.quantity * node.bonusDrop.chanceBps) / BPS_SCALE : 0);
    const candidate = { ms: node.cycleMs / expected, gold: 0, minimumLevel: node.minimumLevel };
    const previous = costs.get(node.yield.itemId);
    if (previous === undefined || candidate.ms < previous.ms) costs.set(node.yield.itemId, candidate);
  }
  // Iterar até estabilizar resolve cadeias de qualquer profundidade (minério, lingote, peça).
  for (let changed = true; changed;) {
    changed = false;
    for (const recipe of professions.recipes) {
      if (recipe.product.kind !== "stack") continue;
      const inputs = recipe.ingredients.map(({ itemId, quantity }) => ({ cost: costs.get(itemId), quantity }));
      if (inputs.some(({ cost }) => cost === undefined)) continue;
      const total = inputs.reduce((sum, { cost, quantity }) => ({
        ms: sum.ms + (cost?.ms ?? 0) * quantity, gold: sum.gold + (cost?.gold ?? 0) * quantity,
        minimumLevel: Math.max(sum.minimumLevel, cost?.minimumLevel ?? 0),
      }), { ms: recipe.durationMs, gold: Number(recipe.goldCost), minimumLevel: recipe.minimumLevel });
      const unit = { ms: total.ms / recipe.product.quantity, gold: total.gold / recipe.product.quantity, minimumLevel: total.minimumLevel };
      const previous = costs.get(recipe.product.itemId);
      if (previous === undefined || unit.ms < previous.ms - 1e-9) {
        costs.set(recipe.product.itemId, unit);
        changed = true;
      }
    }
  }
  return costs;
}

/**
 * Arbitragem do Mercador contra a fabricação. Por receita: valor dos insumos e do produto no Mercador, margem por
 * unidade e por hora de fabricação. Para a cadeia completa (coleta, fabricação e venda), ouro por hora-personagem
 * contando também o tempo de coleta; `null` quando algum insumo só cai em combate. A comparação com a caça usa o ouro
 * por hora das medições solo.
 */
export function merchantArbitrage(reference: EconomyReferenceContent = defaultContent) {
  const merchant = new Map(reference.npc.merchant.stackPurchases.map(({ itemId, priceGold }) => [itemId, Number(priceGold)]));
  const definitions = new Map(reference.equipment.map((item) => [item.id, item]));
  const units = professionUnitCosts(reference.professions);
  const productValue = (product: ProfessionContent["recipes"][number]["product"]) => {
    if (product.kind === "stack") {
      const price = merchant.get(product.itemId);
      return price === undefined ? null : price * product.quantity;
    }
    const definition = definitions.get(product.definitionId);
    if (definition === undefined) throw new Error(`Equipamento fora do catálogo: ${product.definitionId}`);
    return Number(npcEquipmentPurchasePrice(reference.npc, definition.minimumLevel, product.rarity));
  };
  const gathering = reference.professions.gatheringNodes.map((node) => {
    const expected = node.yield.quantity + (node.bonusDrop === undefined ? 0 : (node.bonusDrop.quantity * node.bonusDrop.chanceBps) / BPS_SCALE);
    const price = merchant.get(node.yield.itemId);
    return {
      nodeId: node.id, professionId: node.professionId, minimumLevel: node.minimumLevel, itemId: node.yield.itemId,
      unitsPerHour: round((expected * hourMs) / node.cycleMs), goldPerHour: price === undefined ? null : round((expected * price * hourMs) / node.cycleMs),
    };
  });
  const recipes = reference.professions.recipes.map((recipe) => {
    const priced = recipe.ingredients.every(({ itemId }) => merchant.has(itemId));
    const inputs = recipe.ingredients.reduce((sum, { itemId, quantity }) => sum + (merchant.get(itemId) ?? 0) * quantity, 0);
    const product = productValue(recipe.product);
    const margin = priced && product !== null ? product - inputs - Number(recipe.goldCost) : null;
    const chain = recipe.ingredients.map(({ itemId, quantity }) => ({ cost: units.get(itemId), quantity }));
    const chainKnown = chain.every(({ cost }) => cost !== undefined) && product !== null;
    const chainMs = recipe.durationMs + chain.reduce((sum, { cost, quantity }) => sum + (cost?.ms ?? 0) * quantity, 0);
    const chainGold = Number(recipe.goldCost) + chain.reduce((sum, { cost, quantity }) => sum + (cost?.gold ?? 0) * quantity, 0);
    return {
      recipeId: recipe.id, professionId: recipe.professionId, minimumLevel: recipe.minimumLevel,
      product: recipe.product.kind === "stack" ? recipe.product.itemId : recipe.product.definitionId,
      inputsAtMerchant: priced ? inputs : null, goldCost: Number(recipe.goldCost), productAtMerchant: product,
      marginPerUnit: margin, marginPerCraftingHour: margin === null ? null : round((margin * hourMs) / recipe.durationMs),
      chainHours: chainKnown ? round(chainMs / hourMs, 4) : null,
      chainGoldPerCharacterHour: chainKnown && product !== null ? round(((product - chainGold) * hourMs) / chainMs) : null,
      chainMinimumLevel: chainKnown ? Math.max(recipe.minimumLevel, ...chain.map(({ cost }) => cost?.minimumLevel ?? 0)) : null,
    };
  });
  return { gathering, recipes };
}

/** As três tabelas, com as versões de conteúdo usadas. */
export function economyReference(reference: EconomyReferenceContent = defaultContent) {
  return {
    configuration: {
      kind: "economy-reference", professions: reference.professions.version, npc: reference.npc.version,
      enhancement: reference.enhancement.version, recycling: reference.recycling.version,
    },
    enhancement: enhancementExpectedCosts(reference.enhancement),
    dust: dustEffectivePrices(reference),
    arbitrage: merchantArbitrage(reference),
  };
}
