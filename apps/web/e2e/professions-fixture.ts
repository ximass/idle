import {
  type Activity, activity as activitySchema, type ActivityResult, type CharacterProfessions, characterProfessions, type CraftingQuote,
  craftingQuote, type CraftingRecipe, type GatheringNode, type Inventory, type ProfessionCatalog, professionCatalog, type ProfessionId,
  professionId,
} from "@medieval-rpg/contracts";

/**
 * Catálogo, progresso e liquidação simulados de profissões. Espelham os contratos públicos da M4.01; os números
 * são fictícios e não precisam acompanhar o conteúdo experimental da API.
 */
const greenFields = "green-fields";
const hourMs = 3_600_000;

export const professionNodes: readonly GatheringNode[] = [
  { id: `${greenFields}:copper-vein`, locationId: greenFields, professionId: "mining", minimumLevel: 1, cycleMs: 30_000,
    yield: { itemId: "copper-ore", quantity: 1 }, experiencePerCycle: 4 },
  { id: `${greenFields}:iron-outcrop`, locationId: greenFields, professionId: "mining", minimumLevel: 5, cycleMs: 45_000,
    yield: { itemId: "iron-ore", quantity: 1 }, experiencePerCycle: 8, bonusDrop: { itemId: "iron-ore", quantity: 1, chanceBps: 1_500 } },
  { id: `${greenFields}:pine-grove`, locationId: greenFields, professionId: "woodcutting", minimumLevel: 1, cycleMs: 30_000,
    yield: { itemId: "pine-log", quantity: 1 }, experiencePerCycle: 4 },
  { id: `${greenFields}:oak-stand`, locationId: greenFields, professionId: "woodcutting", minimumLevel: 5, cycleMs: 45_000,
    yield: { itemId: "oak-log", quantity: 1 }, experiencePerCycle: 8, bonusDrop: { itemId: "oak-log", quantity: 1, chanceBps: 1_500 } },
  { id: `${greenFields}:silverleaf-meadow`, locationId: greenFields, professionId: "herbalism", minimumLevel: 1, cycleMs: 30_000,
    yield: { itemId: "silverleaf", quantity: 1 }, experiencePerCycle: 4, bonusDrop: { itemId: "silverleaf", quantity: 1, chanceBps: 1_000 } },
  { id: `${greenFields}:flax-field`, locationId: greenFields, professionId: "herbalism", minimumLevel: 3, cycleMs: 40_000,
    yield: { itemId: "flax-fiber", quantity: 2 }, experiencePerCycle: 6 },
];

type RecipeSeed = Omit<CraftingRecipe, "known" | "unlock"> & { readonly unlockLevel?: number; readonly npc?: true };

const recipeSeeds: readonly RecipeSeed[] = [
  { id: "smelt-copper-ingot", professionId: "blacksmithing", minimumLevel: 1, durationMs: 20_000, goldCost: "0", experience: 5,
    ingredients: [{ itemId: "copper-ore", quantity: 3 }], product: { kind: "stack", itemId: "copper-ingot", quantity: 1 } },
  { id: "smelt-iron-ingot", professionId: "blacksmithing", minimumLevel: 3, unlockLevel: 3, durationMs: 30_000, goldCost: "5", experience: 10,
    ingredients: [{ itemId: "iron-ore", quantity: 3 }], product: { kind: "stack", itemId: "iron-ingot", quantity: 1 } },
  { id: "forge-iron-greaves", professionId: "blacksmithing", minimumLevel: 5, unlockLevel: 5, durationMs: 90_000, goldCost: "25", experience: 30,
    ingredients: [{ itemId: "iron-ingot", quantity: 4 }], product: { kind: "equipment", definitionId: "iron-greaves", rarity: "uncommon" } },
  { id: "saw-pine-plank", professionId: "carpentry", minimumLevel: 1, durationMs: 20_000, goldCost: "0", experience: 5,
    ingredients: [{ itemId: "pine-log", quantity: 2 }], product: { kind: "stack", itemId: "pine-plank", quantity: 1 } },
  { id: "craft-wooden-shield", professionId: "carpentry", minimumLevel: 4, unlockLevel: 4, durationMs: 80_000, goldCost: "20", experience: 25,
    ingredients: [{ itemId: "pine-plank", quantity: 4 }, { itemId: "copper-ingot", quantity: 2 }],
    product: { kind: "equipment", definitionId: "wooden-shield", rarity: "common" } },
  { id: "weave-linen-cloth", professionId: "tailoring", minimumLevel: 1, durationMs: 25_000, goldCost: "0", experience: 5,
    ingredients: [{ itemId: "flax-fiber", quantity: 3 }], product: { kind: "stack", itemId: "linen-cloth", quantity: 1 } },
  { id: "sew-linen-sandals", professionId: "tailoring", minimumLevel: 3, unlockLevel: 3, durationMs: 60_000, goldCost: "10", experience: 18,
    ingredients: [{ itemId: "linen-cloth", quantity: 3 }], product: { kind: "equipment", definitionId: "linen-sandals", rarity: "common" } },
  { id: "cast-copper-ring", professionId: "jewelcrafting", minimumLevel: 1, durationMs: 45_000, goldCost: "10", experience: 12,
    ingredients: [{ itemId: "copper-ingot", quantity: 2 }], product: { kind: "equipment", definitionId: "copper-ring", rarity: "common" } },
  { id: "brew-minor-health-potion", professionId: "alchemy", minimumLevel: 1, durationMs: 20_000, goldCost: "2", experience: 6,
    ingredients: [{ itemId: "silverleaf", quantity: 3 }], product: { kind: "stack", itemId: "minor-health-potion", quantity: 2 } },
  // Receitas de origem NPC (M4.02): só o Vendedor de receitas da Capital as ensina.
  { id: "forge-iron-cap", professionId: "blacksmithing", minimumLevel: 4, npc: true, durationMs: 60_000, goldCost: "15", experience: 20,
    ingredients: [{ itemId: "iron-ingot", quantity: 3 }], product: { kind: "equipment", definitionId: "iron-cap", rarity: "uncommon" } },
  { id: "sew-linen-hood", professionId: "tailoring", minimumLevel: 3, npc: true, durationMs: 60_000, goldCost: "8", experience: 16,
    ingredients: [{ itemId: "linen-cloth", quantity: 3 }], product: { kind: "equipment", definitionId: "linen-hood", rarity: "common" } },
];

export const professionRules = { activityLimitMs: 12 * hourMs, maxQueueEntries: 16 } as const;

/** Estado simulado de profissões: nível e XP no nível por personagem, receitas aprendidas e relógio avançado. */
export interface ProfessionsMock {
  /** Nível e XP já obtido no nível; profissões ausentes estão no nível 1 sem XP. */
  levels: Record<string, Partial<Record<ProfessionId, { level: number; into: number }>>>;
  /** Receitas aprendidas pela conta além das iniciais. */
  learned: string[];
  /** Tempo que o servidor simulado "avançou" desde o início das atividades de profissão. */
  advanceMs: number;
  /** Reservas ativas por atividade, devolvidas ao encerrar. */
  reservations: Record<string, { stacks: { itemId: string; quantity: bigint }[]; gold: bigint }>;
}

export function emptyProfessionsMock(): ProfessionsMock {
  return { levels: {}, learned: [], advanceMs: 0, reservations: {} };
}

export function experienceToNextLevel(level: number): number {
  return 50 + 25 * level + 10 * level * level;
}

function levelOf(mock: ProfessionsMock, characterId: string, id: ProfessionId): { level: number; into: number } {
  return mock.levels[characterId]?.[id] ?? { level: 1, into: 0 };
}

export function characterLevel(mock: ProfessionsMock, characterId: string, id: ProfessionId): number {
  return levelOf(mock, characterId, id).level;
}

export function progressFor(mock: ProfessionsMock, characterId: string): CharacterProfessions {
  return characterProfessions.parse({
    characterId,
    professions: professionId.options.map((id) => {
      const { level, into } = levelOf(mock, characterId, id);
      let total = into;
      for (let past = 1; past < level; past += 1) total += experienceToNextLevel(past);
      return {
        professionId: id, kind: ["mining", "woodcutting", "herbalism"].includes(id) ? "gathering" : "crafting", level,
        experience: String(total), experienceIntoLevel: String(into), experienceToNextLevel: String(experienceToNextLevel(level)),
      };
    }),
  });
}

export function catalogFor(mock: ProfessionsMock): ProfessionCatalog {
  return professionCatalog.parse({
    version: "professions-mock", inventoryVersion: "inventory-mock", ...professionRules,
    nodes: professionNodes,
    recipes: recipeSeeds.map(({ unlockLevel, npc, ...recipe }) => ({
      ...recipe,
      unlock: npc === true ? { kind: "npc" } : unlockLevel === undefined ? { kind: "starter" } : { kind: "level", level: unlockLevel },
      known: (unlockLevel === undefined && npc !== true) || mock.learned.includes(recipe.id),
    })),
  });
}

export class RuleError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Valida a fila como a API: receita, conhecimento da conta, nível do fabricante e limites; depois cota. */
export function quoteFor(
  mock: ProfessionsMock, inventory: Inventory, characterId: string, queue: readonly { recipeId: string; quantity: number }[],
): CraftingQuote {
  const catalog = catalogFor(mock);
  if (queue.length > catalog.maxQueueEntries) throw new RuleError(400, "A fila excede o limite de entradas.");
  let durationMs = 0;
  let units = 0;
  let gold = 0n;
  const needs = new Map<string, bigint>();
  for (const { recipeId, quantity } of queue) {
    const recipe = catalog.recipes.find(({ id }) => id === recipeId);
    if (recipe === undefined) throw new RuleError(400, "Receita inexistente.");
    if (!recipe.known) throw new RuleError(409, "Receita desconhecida pela conta.");
    if (characterLevel(mock, characterId, recipe.professionId) < recipe.minimumLevel) {
      throw new RuleError(409, "Nível profissional do fabricante insuficiente para a receita.");
    }
    durationMs += recipe.durationMs * quantity;
    units += quantity;
    gold += BigInt(recipe.goldCost) * BigInt(quantity);
    for (const { itemId, quantity: amount } of recipe.ingredients) {
      needs.set(itemId, (needs.get(itemId) ?? 0n) + BigInt(amount * quantity));
    }
  }
  if (durationMs > catalog.activityLimitMs) throw new RuleError(400, "A fila excede o limite de 12 horas.");
  const stacks = [...needs].map(([itemId, quantity]) => ({ itemId, quantity: quantity.toString() }));
  const available = stacks.map(({ itemId }) => ({
    itemId, quantity: inventory.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0",
  }));
  const sufficient = BigInt(inventory.gold) >= gold
    && stacks.every(({ itemId, quantity }) => BigInt(available.find((stack) => stack.itemId === itemId)?.quantity ?? "0") >= BigInt(quantity));
  return craftingQuote.parse({
    queue, units, durationMs, reservation: { stacks, gold: gold.toString() }, available: { stacks: available, gold: inventory.gold },
    sufficient,
  });
}

const emptyResult: ActivityResult = {
  experience: "0", gold: "0", loot: [], equipmentGrants: [], consumed: [], returned: [],
  victories: 0, defeats: 0, draws: 0, interrupted: 0, level: null,
};

/** Atividade de coleta aberta, iniciada `elapsedMs` antes do relógio do navegador, com ciclos já confirmados. */
export function gatheringActivity(characterId: string, nodeId: string, elapsedMs = 0, id?: string): Activity {
  const node = professionNodes.find((entry) => entry.id === nodeId);
  if (node === undefined) throw new Error(`Nó desconhecido: ${nodeId}`);
  const cycles = Math.floor(elapsedMs / node.cycleMs);
  const started = Date.now() - elapsedMs;
  return activitySchema.parse({
    id: id ?? `019ad300-0000-7000-8000-${characterId.slice(-12)}`,
    characterId, runnerId: "gathering:professions-mock", kind: "gathering", locationId: null,
    startedAt: new Date(started).toISOString(), expiresAt: new Date(started + professionRules.activityLimitMs).toISOString(),
    processedMs: elapsedMs, stopMs: null, finishedAt: null,
    result: {
      ...emptyResult,
      loot: cycles === 0 ? [] : [{ itemId: node.yield.itemId, quantity: String(cycles * node.yield.quantity) }],
      profession: {
        cycles, completed: [], goldConsumed: "0", goldReturned: "0", learnedRecipes: [],
        progress: cycles === 0 ? [] : [{ professionId: node.professionId, experience: String(cycles * node.experiencePerCycle), levelBefore: 1, level: 1 }],
      },
    },
    profession: { kind: "gathering", nodeId, professionId: node.professionId, completedCycles: cycles, cycleMs: node.cycleMs },
  });
}

/** Reserva inicial da fila inteira: insumos e ouro de todas as unidades, como a API grava ao iniciar. */
function queueReservation(queue: readonly { recipeId: string; quantity: number }[]): { stacks: { itemId: string; quantity: string }[]; gold: string } {
  const recipes = new Map(recipeSeeds.map((recipe) => [recipe.id, recipe]));
  const needs = new Map<string, bigint>();
  let gold = 0n;
  for (const { recipeId, quantity } of queue) {
    const recipe = recipes.get(recipeId);
    if (recipe === undefined) throw new Error(`Receita desconhecida: ${recipeId}`);
    gold += BigInt(recipe.goldCost) * BigInt(quantity);
    for (const { itemId, quantity: amount } of recipe.ingredients) needs.set(itemId, (needs.get(itemId) ?? 0n) + BigInt(amount * quantity));
  }
  return { stacks: [...needs].map(([itemId, quantity]) => ({ itemId, quantity: quantity.toString() })), gold: gold.toString() };
}

/** Atividade de fabricação aberta; a reserva é a da fila inteira, e as unidades confirmadas começam em zero. */
export function craftingActivity(
  characterId: string, queue: readonly { recipeId: string; quantity: number }[], elapsedMs = 0, id?: string,
): Activity {
  const recipes = new Map(recipeSeeds.map((recipe) => [recipe.id, recipe]));
  const durationMs = queue.reduce((sum, { recipeId, quantity }) => sum + (recipes.get(recipeId)?.durationMs ?? 0) * quantity, 0);
  const units = queue.reduce((sum, { quantity }) => sum + quantity, 0);
  const started = Date.now() - elapsedMs;
  return activitySchema.parse({
    id: id ?? `019ad301-0000-7000-8000-${characterId.slice(-12)}`,
    characterId, runnerId: "crafting:professions-mock", kind: "crafting", locationId: null,
    startedAt: new Date(started).toISOString(), expiresAt: new Date(started + professionRules.activityLimitMs).toISOString(),
    processedMs: elapsedMs, stopMs: null, finishedAt: null,
    result: { ...emptyResult, profession: { units: 0, completed: [], progress: [], goldConsumed: "0", goldReturned: "0", learnedRecipes: [] } },
    profession: { kind: "crafting", queue, units, completedUnits: 0, durationMs, reserved: queueReservation(queue) },
  });
}

function addStack(inventory: Inventory, itemId: string, quantity: bigint): Inventory {
  if (quantity <= 0n) return inventory;
  const known = inventory.stacks.some((stack) => stack.itemId === itemId);
  return {
    ...inventory,
    stacks: known
      ? inventory.stacks.map((stack) => stack.itemId === itemId ? { ...stack, quantity: (BigInt(stack.quantity) + quantity).toString() } : stack)
      : [...inventory.stacks, { itemId, quantity: quantity.toString() }],
  };
}

export interface Settlement {
  readonly activity: Activity;
  readonly inventory: Inventory;
}

/** Mensagem da API ao excluir um personagem com a coleta aberta: excluir não pode cortar o ciclo em andamento. */
export const gatheringDismissalMessage = "Encerre a coleta e aguarde o fim do ciclo atual antes de excluir o personagem.";

/**
 * Instante (ms desde o início) em que o pedido de parada feito em `requestedMs` encerra a coleta: a primeira fronteira
 * de ciclo igual ou posterior, limitada ao prazo. Um ciclo iniciado nunca é interrompido.
 */
export function scheduledStopMs(cycleMs: number, requestedMs: number): number {
  return Math.min(Math.ceil(requestedMs / cycleMs) * cycleMs, professionRules.activityLimitMs);
}

/** Tempo decorrido da atividade: relógio real mais o avanço simulado, limitado ao prazo. */
function elapsedOf(mock: ProfessionsMock, current: Activity): number {
  return Math.min(professionRules.activityLimitMs, Date.now() - Date.parse(current.startedAt) + mock.advanceMs);
}

function gatheringNode(current: Activity): GatheringNode {
  const nodeId = current.profession?.kind === "gathering" ? current.profession.nodeId : undefined;
  const node = professionNodes.find(({ id }) => id === nodeId);
  if (node === undefined) throw new Error("Nó desconhecido.");
  return node;
}

/** Resultado confirmado da coleta com `cycles` ciclos concluídos. */
function gatheringResult(current: Activity, node: GatheringNode, cycles: number, level: number): ActivityResult {
  return {
    ...current.result,
    loot: cycles === 0 ? [] : [{ itemId: node.yield.itemId, quantity: String(cycles * node.yield.quantity) }],
    profession: {
      cycles, completed: [], goldConsumed: "0", goldReturned: "0", learnedRecipes: [],
      progress: cycles === 0 ? [] : [{ professionId: node.professionId, experience: String(cycles * node.experiencePerCycle), levelBefore: level, level }],
    },
  };
}

/**
 * Encerra a atividade de profissão como a API: a fabricação não rende produto parcial da unidade em andamento (D-306) e
 * a reserva não consumida volta à conta; a coleta fecha no instante agendado e entrega o ciclo que termina nele.
 * `atMs` fixa o instante de encerramento; sem ele vale o tempo decorrido (relógio real mais `advanceMs`).
 */
export function settleProfession(
  mock: ProfessionsMock, inventory: Inventory, current: Activity, reason: "stopped", atMs?: number,
): Settlement {
  const info = current.profession;
  if (info === undefined) throw new Error("Atividade sem profissão.");
  const elapsed = atMs ?? elapsedOf(mock, current);
  const base = { ...current, processedMs: elapsed, stopMs: elapsed, finishedAt: new Date().toISOString(), endReason: reason } as const;
  let next = inventory;

  if (info.kind === "gathering") {
    const node = gatheringNode(current);
    const cycles = Math.floor(elapsed / node.cycleMs);
    next = addStack(next, node.yield.itemId, BigInt(cycles * node.yield.quantity));
    const level = levelOf(mock, current.characterId, node.professionId);
    mock.levels[current.characterId] = {
      ...mock.levels[current.characterId], [node.professionId]: { ...level, into: level.into + cycles * node.experiencePerCycle },
    };
    return {
      activity: activitySchema.parse({ ...base, result: gatheringResult(current, node, cycles, level.level), profession: { ...info, completedCycles: cycles } }),
      inventory: next,
    };
  }

  const recipes = new Map(recipeSeeds.map((recipe) => [recipe.id, recipe]));
  let clock = 0;
  const completed = new Map<string, number>();
  const loot = new Map<string, bigint>();
  const grants: string[] = [];
  const experience = new Map<ProfessionId, number>();
  const consumed = new Map<string, bigint>();
  let goldConsumed = 0n;
  let completedUnits = 0;
  outer: for (const { recipeId, quantity } of info.queue) {
    const recipe = recipes.get(recipeId);
    if (recipe === undefined) continue;
    for (let unit = 0; unit < quantity; unit += 1) {
      clock += recipe.durationMs;
      if (clock > elapsed) break outer;
      completedUnits += 1;
      completed.set(recipeId, (completed.get(recipeId) ?? 0) + 1);
      if (recipe.product.kind === "stack") loot.set(recipe.product.itemId, (loot.get(recipe.product.itemId) ?? 0n) + BigInt(recipe.product.quantity));
      else grants.push(recipe.product.definitionId);
      experience.set(recipe.professionId, (experience.get(recipe.professionId) ?? 0) + recipe.experience);
      goldConsumed += BigInt(recipe.goldCost);
      for (const { itemId, quantity: amount } of recipe.ingredients) consumed.set(itemId, (consumed.get(itemId) ?? 0n) + BigInt(amount));
    }
  }

  const reservation = mock.reservations[current.id] ?? { stacks: [], gold: 0n };
  const returned = reservation.stacks.map(({ itemId, quantity }) => ({ itemId, quantity: quantity - (consumed.get(itemId) ?? 0n) }))
    .filter(({ quantity }) => quantity > 0n);
  for (const { itemId, quantity } of returned) next = addStack(next, itemId, quantity);
  for (const [itemId, quantity] of loot) next = addStack(next, itemId, quantity);
  const goldReturned = reservation.gold - goldConsumed;
  next = { ...next, gold: (BigInt(next.gold) + (goldReturned > 0n ? goldReturned : 0n)).toString() };
  delete mock.reservations[current.id];

  const result = {
    ...current.result,
    loot: [...loot].map(([itemId, quantity]) => ({ itemId, quantity: quantity.toString() })),
    equipmentGrants: grants,
    consumed: [...consumed].map(([itemId, quantity]) => ({ itemId, quantity: quantity.toString() })),
    returned: returned.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() })),
    profession: {
      units: completedUnits,
      completed: [...completed].map(([recipeId, units]) => ({ recipeId, units })),
      progress: [...experience].map(([id, xp]) => {
        const level = levelOf(mock, current.characterId, id);
        mock.levels[current.characterId] = { ...mock.levels[current.characterId], [id]: { ...level, into: level.into + xp } };
        return { professionId: id, experience: String(xp), levelBefore: level.level, level: level.level };
      }),
      goldConsumed: goldConsumed.toString(), goldReturned: (goldReturned > 0n ? goldReturned : 0n).toString(), learnedRecipes: [],
    },
  };
  const finished = completedUnits === info.units;
  return {
    activity: activitySchema.parse({
      ...base, endReason: finished ? "completed" : reason, result,
      // Encerrada, a reserva voltou à conta ou foi consumida: nada segue comprometido.
      profession: { ...info, completedUnits, reserved: { stacks: [], gold: "0" } },
    }),
    inventory: next,
  };
}

/** Débito imediato da reserva, como a API: insumos e ouro de toda a fila saem do disponível. */
export function reserveQueue(mock: ProfessionsMock, inventory: Inventory, activityId: string, quote: CraftingQuote): Inventory {
  const stacks = quote.reservation.stacks.map(({ itemId, quantity }) => ({ itemId, quantity: BigInt(quantity) }));
  mock.reservations[activityId] = { stacks, gold: BigInt(quote.reservation.gold) };
  return {
    ...inventory,
    gold: (BigInt(inventory.gold) - BigInt(quote.reservation.gold)).toString(),
    stacks: inventory.stacks.map((stack) => {
      const reserved = stacks.find(({ itemId }) => itemId === stack.itemId)?.quantity ?? 0n;
      return reserved === 0n ? stack : { ...stack, quantity: (BigInt(stack.quantity) - reserved).toString() };
    }),
  };
}

/**
 * Pedido de parada como a API: a fabricação encerra na hora; a coleta agenda o encerramento para o fim do ciclo atual e
 * segue aberta até lá (nenhum ciclo iniciado é cortado). Repetir o pedido mantém o instante já agendado.
 */
export function stopProfession(mock: ProfessionsMock, inventory: Inventory, current: Activity): Settlement {
  if (current.profession?.kind !== "gathering") return settleProfession(mock, inventory, current, "stopped");
  if (current.stopMs !== null) return reconcileProfession(mock, inventory, current);
  const node = gatheringNode(current);
  const elapsed = elapsedOf(mock, current);
  const stopMs = scheduledStopMs(node.cycleMs, elapsed);
  if (stopMs <= elapsed) return settleProfession(mock, inventory, current, "stopped", stopMs);
  return { activity: confirmedUntil(mock, current, node, elapsed, stopMs), inventory };
}

/** A coleta aberta com parada agendada: confirma o andamento até agora e fecha no instante agendado quando ele chega. */
export function reconcileProfession(mock: ProfessionsMock, inventory: Inventory, current: Activity): Settlement {
  if (current.finishedAt !== null || current.stopMs === null || current.profession?.kind !== "gathering") return { activity: current, inventory };
  const elapsed = elapsedOf(mock, current);
  if (elapsed >= current.stopMs) return settleProfession(mock, inventory, current, "stopped", current.stopMs);
  return { activity: confirmedUntil(mock, current, gatheringNode(current), elapsed, current.stopMs), inventory };
}

function confirmedUntil(mock: ProfessionsMock, current: Activity, node: GatheringNode, elapsed: number, stopMs: number): Activity {
  const cycles = Math.floor(elapsed / node.cycleMs);
  const { profession } = current;
  if (profession?.kind !== "gathering") throw new Error("Atividade sem coleta.");
  return activitySchema.parse({
    ...current, processedMs: elapsed, stopMs,
    result: gatheringResult(current, node, cycles, levelOf(mock, current.characterId, node.professionId).level),
    profession: { ...profession, completedCycles: cycles },
  });
}
