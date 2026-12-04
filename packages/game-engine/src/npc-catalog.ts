import {
  type CraftingRecipeDefinition,
  type EnhancementItemCatalog,
  type EnhancementRules,
  type EquipmentRarity,
  equipmentRarities,
  type NpcCatalog,
  type NpcStackPrice,
  type ProfessionContent,
} from "@medieval-rpg/game-types";
import { equipmentTierIndex, validateEquipmentTiers } from "./equipment-tier.js";
import { requireValue } from "./numeric.js";
import { maxProfessionQuantity, professionIdentifier } from "./validate-profession-content.js";

function validPrice(value: unknown): value is bigint {
  return typeof value === "bigint" && value >= 1n && value <= maxProfessionQuantity;
}

/** Preço por unidade que o Mercador paga por um equipamento do patamar e da raridade; o aprimoramento não conta. */
export function npcEquipmentPurchasePrice(catalog: NpcCatalog, itemMinimumLevel: number, rarity: EquipmentRarity): bigint {
  const tiers = catalog.merchant.equipmentPurchases;
  const tier = tiers[equipmentTierIndex(tiers, itemMinimumLevel)];
  requireValue(tier !== undefined, "merchant.equipmentPurchases", "patamar ausente");
  return tier.priceGold[rarity];
}

function validateStackPrices(
  prices: readonly NpcStackPrice[],
  field: string,
  stackIds: ReadonlySet<string>,
  dustItemId: string,
): Map<string, bigint> {
  requireValue(Array.isArray(prices), field, "esperada lista");
  const byItem = new Map<string, bigint>();
  for (const [index, price] of prices.entries()) {
    const path = `${field}[${index}]`;
    const itemId = professionIdentifier(price.itemId, `${path}.itemId`);
    requireValue(stackIds.has(itemId), `${path}.itemId`, "item fora do catálogo de inventário");
    // D-315: o pó só nasce da reciclagem; nenhum NPC o vende nem o compra.
    requireValue(itemId !== dustItemId, `${path}.itemId`, "o pó de aprimoramento não é negociado com NPCs");
    requireValue(!byItem.has(itemId), `${path}.itemId`, "item repetido");
    requireValue(validPrice(price.priceGold), `${path}.priceGold`, "esperado BigInt positivo dentro do limite de armazenamento");
    byItem.set(itemId, price.priceGold);
  }
  return byItem;
}

function validateEquipmentPurchases(catalog: NpcCatalog): void {
  const tiers = catalog.merchant.equipmentPurchases;
  validateEquipmentTiers(tiers, "merchant.equipmentPurchases");
  let previous: Partial<Record<EquipmentRarity, bigint>> = {};
  for (const [index, tier] of tiers.entries()) {
    const field = `merchant.equipmentPurchases[${index}].priceGold`;
    requireValue(typeof tier.priceGold === "object" && tier.priceGold !== null, field, "esperado objeto");
    let lower = 0n;
    for (const rarity of equipmentRarities) {
      const price = tier.priceGold[rarity];
      requireValue(validPrice(price), `${field}.${rarity}`, "esperado BigInt positivo dentro do limite de armazenamento");
      requireValue(price > lower, `${field}.${rarity}`, "o preço precisa crescer com a raridade");
      requireValue(price >= (previous[rarity] ?? 0n), `${field}.${rarity}`, "o preço não pode diminuir com o patamar");
      lower = price;
    }
    previous = tier.priceGold;
  }
}

/** Valor em ouro como fração exata: custos por unidade de receitas que rendem mais de uma unidade não são inteiros. */
interface Gold {
  readonly numerator: bigint;
  readonly denominator: bigint;
}

const wholeGold = (amount: bigint): Gold => ({ numerator: amount, denominator: 1n });
const addGold = (a: Gold, b: Gold): Gold => ({
  numerator: a.numerator * b.denominator + b.numerator * a.denominator, denominator: a.denominator * b.denominator,
});
const scaleGold = (a: Gold, factor: bigint): Gold => ({ numerator: a.numerator * factor, denominator: a.denominator });
const divideGold = (a: Gold, divisor: bigint): Gold => ({ numerator: a.numerator, denominator: a.denominator * divisor });
/** Negativo, zero ou positivo conforme `a` seja menor, igual ou maior que `b`. */
const compareGold = (a: Gold, b: Gold): bigint => a.numerator * b.denominator - b.numerator * a.denominator;
const greatestCommonDivisor = (a: bigint, b: bigint): bigint => (b === 0n ? a : greatestCommonDivisor(b, a % b));
/** Fração irredutível; inteira quando possível. */
function formatGold({ numerator, denominator }: Gold): string {
  const divisor = greatestCommonDivisor(numerator, denominator);
  const [top, bottom] = [numerator / divisor, denominator / divisor];
  return bottom === 1n ? `${top}` : `${top}/${bottom}`;
}

/**
 * Custo por unidade, em ouro, de obter um item empilhável usando só o Mercador: comprá-lo do NPC ou fabricá-lo por
 * receitas cujos insumos também sejam obteníveis assim. Devolve `null` quando algum insumo não é obtível.
 *
 * O custo é conservador no sentido da anti-arbitragem: é o custo amortizado, em fração exata (o custo de uma execução
 * dividido pelas unidades que ela rende), sem arredondar o número de execuções para cima. Uma receita que rende mais de
 * uma unidade deixa uma sobra revendável ou reutilizável por outra receita; cobrar o lote inteiro por uma unidade
 * esconderia o lucro de repetir o ciclo até consumir as sobras. O custo amortizado é o menor possível de qualquer
 * quantidade, então a revenda que o supera em uma execução o supera em qualquer escala.
 */
function makeUnitAcquisitionCost(sells: ReadonlyMap<string, bigint>, recipes: readonly CraftingRecipeDefinition[]) {
  const memo = new Map<string, Gold | null>();
  const visiting = new Set<string>();
  // Resultados calculados com um ciclo cortado dependem do caminho percorrido e por isso não entram no memo.
  let cycleCuts = 0;
  const unitCost = (itemId: string): Gold | null => {
    if (memo.has(itemId)) return memo.get(itemId) ?? null;
    if (visiting.has(itemId)) {
      cycleCuts += 1;
      return null;
    }
    const cutsBefore = cycleCuts;
    visiting.add(itemId);
    const direct = sells.get(itemId);
    let best: Gold | null = direct === undefined ? null : wholeGold(direct);
    for (const recipe of recipes) {
      if (recipe.product.kind !== "stack" || recipe.product.itemId !== itemId) continue;
      const perRun = runInputCost(recipe);
      if (perRun === null) continue;
      const perUnit = divideGold(perRun, BigInt(recipe.product.quantity));
      if (best === null || compareGold(perUnit, best) < 0n) best = perUnit;
    }
    visiting.delete(itemId);
    if (cycleCuts === cutsBefore) memo.set(itemId, best);
    return best;
  };
  const runInputCost = (recipe: CraftingRecipeDefinition): Gold | null => {
    let total = wholeGold(recipe.goldCost);
    for (const ingredient of recipe.ingredients) {
      const ingredientCost = unitCost(ingredient.itemId);
      if (ingredientCost === null) return null;
      total = addGold(total, scaleGold(ingredientCost, BigInt(ingredient.quantity)));
    }
    return total;
  };
  return runInputCost;
}

/**
 * Anti-arbitragem (D-317): a receita cujos insumos o Mercador fornece, direta ou transitivamente por outras receitas,
 * não pode render, ao ser revendida ao Mercador, mais que o custo amortizado desses insumos mais o ouro da receita. Sem
 * ciclo positivo de ouro: comprar, fabricar e vender nunca deixa lucro, mesmo repetindo receitas que rendem várias
 * unidades até consumir as sobras.
 */
function rejectRecipeArbitrage(
  catalog: NpcCatalog,
  inventory: EnhancementItemCatalog,
  professions: ProfessionContent,
  sells: ReadonlyMap<string, bigint>,
  purchases: ReadonlyMap<string, bigint>,
): void {
  const minimumLevels = new Map(inventory.equipment.map(({ id, minimumLevel }) => [id, minimumLevel]));
  const inputCost = makeUnitAcquisitionCost(sells, professions.recipes);
  for (const [index, recipe] of professions.recipes.entries()) {
    let resale: bigint | undefined;
    if (recipe.product.kind === "stack") {
      const unit = purchases.get(recipe.product.itemId);
      if (unit !== undefined) resale = unit * BigInt(recipe.product.quantity);
    } else {
      const minimumLevel = minimumLevels.get(recipe.product.definitionId);
      requireValue(minimumLevel !== undefined, `recipes[${index}].product.definitionId`, "equipamento fora do catálogo de inventário");
      resale = npcEquipmentPurchasePrice(catalog, minimumLevel, recipe.product.rarity);
    }
    if (resale === undefined) continue;
    const cost = inputCost(recipe);
    if (cost === null) continue;
    requireValue(
      compareGold(wholeGold(resale), cost) <= 0n,
      `recipes[${index}]`,
      `arbitragem: a revenda de ${recipe.id} ao Mercador (${resale}) excede os insumos comprados do NPC mais o ouro da receita (${formatGold(cost)})`,
    );
  }
}

/**
 * Valida o catálogo de NPCs contra o inventário, o conteúdo de profissões e as regras de aprimoramento declarados
 * (D-315 e D-317). Confere itens e receitas existentes, preços positivos, preço de equipamento crescente com raridade e
 * patamar, nenhum pó à venda ou em compra, uma oferta para cada receita de origem `npc` (e só para elas), compra pelo
 * NPC menor que a venda pelo NPC para todo item negociado nos dois sentidos e a ausência de arbitragem nas receitas.
 * Lança `RangeError` com o campo.
 */
export function validateNpcCatalog(
  catalog: NpcCatalog,
  inventory: EnhancementItemCatalog,
  professions: ProfessionContent,
  enhancementRules: Pick<EnhancementRules, "dustItemId" | "inventoryVersion">,
): void {
  professionIdentifier(catalog.version, "version");
  requireValue(catalog.inventoryVersion === inventory.version, "inventoryVersion", "catálogo de inventário incompatível");
  requireValue(catalog.professionsVersion === professions.version, "professionsVersion", "conteúdo de profissões incompatível");
  requireValue(professions.inventoryVersion === inventory.version, "professionsVersion", "profissões usam outro catálogo de inventário");
  requireValue(enhancementRules.inventoryVersion === inventory.version, "enhancementRules", "regras usam outro catálogo de inventário");

  const stackIds = new Set(inventory.stackIds);
  const sells = validateStackPrices(catalog.merchant.sells, "merchant.sells", stackIds, enhancementRules.dustItemId);
  const purchases = validateStackPrices(catalog.merchant.stackPurchases, "merchant.stackPurchases", stackIds, enhancementRules.dustItemId);
  validateEquipmentPurchases(catalog);
  for (const [itemId, sellPrice] of sells) {
    const buyPrice = purchases.get(itemId);
    requireValue(
      buyPrice === undefined || buyPrice < sellPrice,
      "merchant.stackPurchases",
      `${itemId}: o preço de compra pelo NPC (${buyPrice}) precisa ser menor que o de venda (${sellPrice})`,
    );
  }

  requireValue(Array.isArray(catalog.recipeVendor.offers), "recipeVendor.offers", "esperada lista");
  const npcRecipes = new Set(professions.recipes.filter(({ origin }) => origin === "npc").map(({ id }) => id));
  const offered = new Set<string>();
  for (const [index, offer] of catalog.recipeVendor.offers.entries()) {
    const field = `recipeVendor.offers[${index}]`;
    const recipeId = professionIdentifier(offer.recipeId, `${field}.recipeId`);
    requireValue(npcRecipes.has(recipeId), `${field}.recipeId`, "esperada receita de origem npc do conteúdo de profissões");
    requireValue(!offered.has(recipeId), `${field}.recipeId`, "receita repetida");
    requireValue(validPrice(offer.priceGold), `${field}.priceGold`, "esperado BigInt positivo dentro do limite de armazenamento");
    offered.add(recipeId);
  }
  for (const recipeId of npcRecipes) {
    requireValue(offered.has(recipeId), "recipeVendor.offers", `a receita ${recipeId} de origem npc não tem oferta`);
  }

  rejectRecipeArbitrage(catalog, inventory, professions, sells, purchases);
}
