import {
  type CraftingRecipeDefinition,
  type ItemAmount,
  type ProfessionContent,
  type ProfessionId,
  type ProfessionItemCatalog,
  equipmentRarities,
  professionIds,
  professionKinds,
} from "@medieval-rpg/game-types";
import { chance, integer, requireValue } from "./numeric.js";
import { validateProfessionExperienceCurve } from "./profession-progression.js";

/** Limite de armazenamento de quantidades persistentes (BIGINT com sinal de 64 bits). */
export const maxProfessionQuantity = 9_223_372_036_854_775_807n;
/** Duração mínima de um ciclo ou de uma unidade; limita a 43.200 passos por atividade de 12 h. */
export const minProfessionStepMs = 1_000;
const maxActivityLimitMs = 7 * 24 * 3_600_000;

export function professionIdentifier(value: unknown, field: string): string {
  requireValue(
    typeof value === "string" && /^[a-z0-9][a-z0-9.:-]{0,127}$/.test(value),
    field,
    "identificador inválido",
  );
  return value;
}

function validateAmount(amount: ItemAmount, stackIds: ReadonlySet<string>, field: string): void {
  requireValue(typeof amount === "object" && amount !== null, field, "esperado objeto");
  requireValue(stackIds.has(professionIdentifier(amount.itemId, `${field}.itemId`)), `${field}.itemId`, "item fora do catálogo de inventário");
  integer(amount.quantity, `${field}.quantity`, 1);
}

function validateProfessions(content: ProfessionContent): ReadonlySet<ProfessionId> {
  const seen = new Set<ProfessionId>();
  requireValue(Array.isArray(content.professions), "professions", "esperada lista");
  for (const [index, profession] of content.professions.entries()) {
    const field = `professions[${index}]`;
    const id = professionIds.find((candidate) => candidate === profession.id);
    requireValue(id !== undefined, `${field}.id`, "profissão inexistente");
    requireValue(!seen.has(id), `${field}.id`, "profissão duplicada");
    requireValue(profession.kind === professionKinds[id], `${field}.kind`, "categoria incompatível com a profissão");
    seen.add(id);
  }
  requireValue(seen.size === professionIds.length, "professions", "esperadas as oito profissões");
  return seen;
}

function knownProfession(value: unknown, professions: ReadonlySet<ProfessionId>, field: string): ProfessionId {
  const id = professionIds.find((candidate) => candidate === value);
  requireValue(id !== undefined && professions.has(id), field, "profissão inexistente");
  return id;
}

function validateRecipe(
  recipe: CraftingRecipeDefinition,
  index: number,
  professions: ReadonlySet<ProfessionId>,
  catalog: ProfessionItemCatalog,
  stackIds: ReadonlySet<string>,
  equipmentIds: ReadonlySet<string>,
): void {
  const field = `recipes[${index}]`;
  const professionId = knownProfession(recipe.professionId, professions, `${field}.professionId`);
  requireValue(professionKinds[professionId] === "crafting", `${field}.professionId`, "receita exige profissão de produção");
  integer(recipe.minimumLevel, `${field}.minimumLevel`, 1);
  const starter = recipe.starter !== undefined;
  const unlocking = recipe.unlockLevel !== undefined;
  requireValue(recipe.origin === undefined || recipe.origin === "npc", `${field}.origin`, "origem desconhecida");
  if (recipe.origin === "npc") {
    // D-317: a receita exclusiva de NPC só é aprendida por compra; nenhuma regra de nível ou inicial a libera.
    requireValue(!starter && !unlocking, `${field}.origin`, "receita de NPC não pode ser starter nem ter unlockLevel");
  } else {
    requireValue(!starter || recipe.starter === true, `${field}.starter`, "esperado true");
    requireValue(starter !== unlocking, `${field}.starter`, "esperado exatamente um entre starter e unlockLevel");
    if (unlocking) integer(recipe.unlockLevel, `${field}.unlockLevel`, 1);
  }
  integer(recipe.durationMs, `${field}.durationMs`, minProfessionStepMs);
  integer(recipe.experience, `${field}.experience`, 0);
  requireValue(
    typeof recipe.goldCost === "bigint" && recipe.goldCost >= 0n && recipe.goldCost <= maxProfessionQuantity,
    `${field}.goldCost`,
    "esperado BigInt entre 0 e o limite de armazenamento",
  );
  requireValue(Array.isArray(recipe.ingredients) && recipe.ingredients.length > 0, `${field}.ingredients`, "lista vazia");
  for (const [ingredientIndex, ingredient] of recipe.ingredients.entries()) {
    validateAmount(ingredient, stackIds, `${field}.ingredients[${ingredientIndex}]`);
  }
  requireValue(
    new Set(recipe.ingredients.map(({ itemId }) => itemId)).size === recipe.ingredients.length,
    `${field}.ingredients`,
    "ingrediente repetido",
  );
  const { product } = recipe;
  requireValue(typeof product === "object" && product !== null, `${field}.product`, "esperado objeto");
  if (product.kind === "stack") {
    validateAmount(product, stackIds, `${field}.product`);
  } else {
    requireValue(product.kind === "equipment", `${field}.product.kind`, "produto desconhecido");
    requireValue(
      equipmentIds.has(professionIdentifier(product.definitionId, `${field}.product.definitionId`)),
      `${field}.product.definitionId`,
      `equipamento fora do catálogo ${catalog.version}`,
    );
    requireValue(equipmentRarities.includes(product.rarity), `${field}.product.rarity`, "raridade desconhecida");
  }
}

/** Receitas não podem depender, direta ou indiretamente, de seu próprio produto empilhável. */
function rejectDependencyCycles(recipes: readonly CraftingRecipeDefinition[]): void {
  const dependencies = new Map<string, Set<string>>();
  for (const { product, ingredients } of recipes) {
    if (product.kind !== "stack") continue;
    const edges = dependencies.get(product.itemId) ?? new Set<string>();
    for (const { itemId } of ingredients) edges.add(itemId);
    dependencies.set(product.itemId, edges);
  }
  const state = new Map<string, "visiting" | "done">();
  const visit = (itemId: string): void => {
    const current = state.get(itemId);
    requireValue(current !== "visiting", "recipes", `ciclo de dependências em ${itemId}`);
    if (current === "done") return;
    state.set(itemId, "visiting");
    for (const next of dependencies.get(itemId) ?? []) visit(next);
    state.set(itemId, "done");
  };
  for (const itemId of dependencies.keys()) visit(itemId);
}

/**
 * Valida o conteúdo de profissões e suas referências ao catálogo de inventário informado. Recusa IDs duplicados,
 * profissões inexistentes, itens fora do catálogo, quantidades e durações inválidas, receitas sem origem (`starter`,
 * `unlockLevel` ou `origin: "npc"`) ou com mais de uma e ciclos de dependência entre receitas. Lança `RangeError`
 * com o campo.
 */
export function validateProfessionContent(content: ProfessionContent, catalog: ProfessionItemCatalog): void {
  professionIdentifier(content.version, "version");
  requireValue(content.inventoryVersion === catalog.version, "inventoryVersion", "catálogo de inventário incompatível");
  integer(content.rules.activityLimitMs, "rules.activityLimitMs", minProfessionStepMs, maxActivityLimitMs);
  integer(content.rules.maxQueueEntries, "rules.maxQueueEntries", 1, 1_000);
  validateProfessionExperienceCurve(content.experienceCurve);
  const professions = validateProfessions(content);
  const stackIds = new Set(catalog.stackIds);
  const equipmentIds = new Set(catalog.equipment.map(({ id }) => id));

  requireValue(Array.isArray(content.gatheringNodes), "gatheringNodes", "esperada lista");
  const nodeIds = new Set<string>();
  for (const [index, node] of content.gatheringNodes.entries()) {
    const field = `gatheringNodes[${index}]`;
    const id = professionIdentifier(node.id, `${field}.id`);
    requireValue(!nodeIds.has(id), `${field}.id`, "ID duplicado");
    nodeIds.add(id);
    professionIdentifier(node.locationId, `${field}.locationId`);
    const professionId = knownProfession(node.professionId, professions, `${field}.professionId`);
    requireValue(professionKinds[professionId] === "gathering", `${field}.professionId`, "nó exige profissão de coleta");
    integer(node.minimumLevel, `${field}.minimumLevel`, 1);
    integer(node.cycleMs, `${field}.cycleMs`, minProfessionStepMs);
    integer(node.experiencePerCycle, `${field}.experiencePerCycle`, 0);
    validateAmount(node.yield, stackIds, `${field}.yield`);
    if (node.bonusDrop !== undefined) {
      validateAmount(node.bonusDrop, stackIds, `${field}.bonusDrop`);
      chance(node.bonusDrop.chanceBps, `${field}.bonusDrop.chanceBps`);
    }
  }

  requireValue(Array.isArray(content.recipes), "recipes", "esperada lista");
  const recipeIds = new Set<string>();
  for (const [index, recipe] of content.recipes.entries()) {
    const id = professionIdentifier(recipe.id, `recipes[${index}].id`);
    requireValue(!recipeIds.has(id), `recipes[${index}].id`, "ID duplicado");
    recipeIds.add(id);
    validateRecipe(recipe, index, professions, catalog, stackIds, equipmentIds);
  }
  rejectDependencyCycles(content.recipes);
}
