import type { CraftingQueueEntry, CraftingRecipe } from "@medieval-rpg/contracts";

/** Teto técnico de unidades por entrada da fila, como o do contrato público. */
export const maxQueueQuantity = 43_200;

/** O que as entradas já montadas na fila vão reservar. Produtos da própria fila não viram insumo dela. */
export function queuedNeeds(queue: readonly CraftingQueueEntry[], recipes: readonly CraftingRecipe[]) {
  const stacks = new Map<string, bigint>();
  let gold = 0n;
  let durationMs = 0n;
  for (const { recipeId, quantity } of queue) {
    const recipe = recipes.find(({ id }) => id === recipeId);
    if (recipe === undefined) continue;
    const units = BigInt(quantity);
    gold += BigInt(recipe.goldCost) * units;
    durationMs += BigInt(recipe.durationMs) * units;
    for (const ingredient of recipe.ingredients) {
      stacks.set(ingredient.itemId, (stacks.get(ingredient.itemId) ?? 0n) + BigInt(ingredient.quantity) * units);
    }
  }
  return { stacks, gold, durationMs };
}

/**
 * Maior número de unidades da receita que ainda cabe no estoque, no ouro, no limite de tempo e no teto por entrada,
 * descontado o que já está na fila. É só uma sugestão: a cotação do servidor decide.
 */
export function maxUnits(input: {
  readonly recipe: CraftingRecipe;
  readonly queue: readonly CraftingQueueEntry[];
  readonly recipes: readonly CraftingRecipe[];
  readonly stock: (itemId: string) => bigint;
  readonly gold: bigint;
  readonly limitMs: number;
  readonly maxEntries: number;
}): number {
  const { recipe, queue, stock } = input;
  const existing = queue.find(({ recipeId }) => recipeId === recipe.id);
  if (existing === undefined && queue.length >= input.maxEntries) return 0;
  const queued = queuedNeeds(queue, input.recipes);
  let smallest = BigInt(maxQueueQuantity - (existing?.quantity ?? 0));
  const goldCost = BigInt(recipe.goldCost);
  const limits = [
    (BigInt(input.limitMs) - queued.durationMs) / BigInt(recipe.durationMs),
    ...recipe.ingredients.map(({ itemId, quantity }) => (stock(itemId) - (queued.stacks.get(itemId) ?? 0n)) / BigInt(quantity)),
    ...(goldCost > 0n ? [(input.gold - queued.gold) / goldCost] : []),
  ];
  for (const limit of limits) {
    if (limit < smallest) smallest = limit;
  }
  return smallest > 0n ? Number(smallest) : 0;
}
