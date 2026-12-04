import {
  type CapitalCatalog, capitalCatalog, enhanceRequest, enhancementAttempt, enhancementQuote, type EquipmentInstance,
  type EquipmentRarity, type EquipmentSlot, type Inventory, merchantPurchaseRequest, merchantPurchaseResult,
  merchantSaleRequest, merchantSaleResult, recipePurchaseRequest, recipePurchaseResult, recyclingConfirmRequest,
  type RecyclingRuleCriteria, recyclingPreview, recyclingPreviewRequest, recyclingResult, recyclingRule, recyclingRuleList,
  recyclingRuleRequest, type RecyclingRule, type StatModifier,
} from "@medieval-rpg/contracts";
import type { MockState } from "./mock-api";
import { catalogFor } from "./professions-fixture";

/**
 * Ferreiro e NPCs da Capital simulados (M4.02). Espelham os contratos públicos e as fórmulas experimentais da API em
 * linhas gerais (chances de D-313, +4% por nível de D-314, pó por raridade); os números são fictícios e a lógica é mínima:
 * serve para exercitar a interface, não para validar o balanceamento.
 */
export const dustItemId = "enhancement-dust";

/** Chance, ouro e pó por nível-alvo (+1 a +10) no primeiro patamar; os outros multiplicam por 3 e por 6. */
const steps = [
  [10_000, 5n, 2n], [8_500, 8n, 2n], [7_000, 12n, 3n], [5_500, 20n, 3n], [4_500, 30n, 4n],
  [3_500, 45n, 5n], [2_500, 65n, 7n], [1_800, 90n, 9n], [1_200, 120n, 12n], [800, 160n, 16n],
] as const;
const rarityOrder: readonly EquipmentRarity[] = ["common", "uncommon", "rare", "epic", "legendary"];
const baseDust: Readonly<Record<EquipmentRarity, bigint>> = { common: 3n, uncommon: 6n, rare: 12n, epic: 24n, legendary: 48n };
const salePrice: Readonly<Record<EquipmentRarity, bigint>> = { common: 6n, uncommon: 15n, rare: 40n, epic: 100n, legendary: 250n };
const ruleLimit = 10;
const batchLimit = 100;

export interface CapitalMock {
  /** Sorteios forçados (0 a 9.999), consumidos na ordem; sem eles o sorteio é 0 e a tentativa dá certo. */
  rolls: number[];
  rules: RecyclingRule[];
  /** Pó investido nos sucessos de cada instância (D-315). */
  invested: Record<string, bigint>;
  /** Modificadores no nível +0 por instância; sem entrada, vale o que o inventário mostra se a instância está em +0. */
  bases: Record<string, StatModifier[]>;
  /** Respostas por chave idempotente: repetir a mesma chave devolve a mesma resposta, sem novo efeito. */
  results: Record<string, Reply>;
  /** Mutações recebidas, na ordem, com a chave idempotente enviada. */
  requests: { path: string; key: string | undefined; body: unknown }[];
  /** Quando definido, a próxima mutação responde com este erro e não tem efeito. */
  failNext?: { status: number; message: string } | undefined;
  /** Soma ao ouro do aprimoramento e ao preço de cada compra do Mercador e de receita: simula o servidor mudar a cotação. */
  bump: bigint;
  counter: number;
}

export function emptyCapitalMock(): CapitalMock {
  return { rolls: [], rules: [], invested: {}, bases: {}, results: {}, requests: [], bump: 0n, counter: 0 };
}

function tierMultiplier(minimumLevel: number): bigint {
  return minimumLevel >= 10 ? 6n : minimumLevel >= 6 ? 3n : 1n;
}

function baseModifiers(mock: CapitalMock, item: EquipmentInstance): StatModifier[] {
  return mock.bases[item.id] ?? item.modifiers;
}

/** Cada nível soma +4% sobre o valor base (D-314), com arredondamento para baixo. */
export function modifiersAt(base: readonly StatModifier[], level: number): StatModifier[] {
  return base.map((modifier) => modifier.kind === "flat"
    ? { ...modifier, amount: Math.floor((modifier.amount * (10_000 + 400 * level)) / 10_000) }
    : { ...modifier, bonusBps: modifier.bonusBps + 400 * level });
}

function dustOf(inventory: Inventory): bigint {
  return BigInt(inventory.stacks.find(({ itemId }) => itemId === dustItemId)?.quantity ?? "0");
}

function withStack(inventory: Inventory, itemId: string, delta: bigint): Inventory {
  const current = BigInt(inventory.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
  const next = current + delta;
  const others = inventory.stacks.filter((stack) => stack.itemId !== itemId);
  return { ...inventory, stacks: next > 0n ? [...others, { itemId, quantity: next.toString() }] : others };
}

function withGold(inventory: Inventory, delta: bigint): Inventory {
  return { ...inventory, gold: (BigInt(inventory.gold) + delta).toString() };
}

function findItem(state: MockState, id: string): EquipmentInstance | undefined {
  return state.inventory.equipment.find((item) => item.id === id);
}

function replaceItem(state: MockState, item: EquipmentInstance): void {
  state.inventory = { ...state.inventory, equipment: state.inventory.equipment.map((entry) => (entry.id === item.id ? item : entry)) };
}

function fail(status: number, message: string): Reply {
  return { status, body: { statusCode: status, message } };
}

interface Reply {
  readonly status: number;
  readonly body?: unknown;
}

export function quoteOf(mock: CapitalMock, state: MockState, item: EquipmentInstance) {
  const level = item.enhancementLevel;
  const step = steps[level];
  const multiplier = tierMultiplier(item.minimumLevel);
  const gold = BigInt(state.inventory.gold);
  const dust = dustOf(state.inventory);
  const base = baseModifiers(mock, item);
  const next = step === undefined ? null : {
    targetLevel: level + 1, successBps: step[0], goldCost: (step[1] * multiplier + mock.bump).toString(), dustCost: (step[2] * multiplier).toString(),
    modifiersBefore: item.modifiers, modifiersAfter: modifiersAt(base, level + 1),
  };
  return enhancementQuote.parse({
    equipmentId: item.id, definitionId: item.definitionId, rarity: item.rarity, slot: item.slot, minimumLevel: item.minimumLevel,
    currentLevel: level, maxLevel: 10, equipped: item.equipped, rulesVersion: "enhancement-mock", next,
    available: { gold: state.inventory.gold, dust: dust.toString() },
    sufficient: next !== null && gold >= BigInt(next.goldCost) && dust >= BigInt(next.dustCost),
  });
}

function matches(rule: RecyclingRuleCriteria, item: EquipmentInstance): boolean {
  return item.equipped === null
    && rarityOrder.indexOf(item.rarity) <= rarityOrder.indexOf(rule.maxRarity)
    && item.minimumLevel <= rule.maxMinimumLevel
    && (rule.slot === undefined || rule.slot === item.slot)
    && (rule.includeEnhanced || item.enhancementLevel === 0);
}

function dustFor(mock: CapitalMock, item: EquipmentInstance): { base: bigint; returned: bigint } {
  return { base: baseDust[item.rarity] * tierMultiplier(item.minimumLevel), returned: (mock.invested[item.id] ?? 0n) / 2n };
}

function previewOf(mock: CapitalMock, state: MockState, selection: ReturnType<typeof recyclingPreviewRequest.parse>["selection"]) {
  const ineligible: { equipmentId: string; reason: "not-found" | "equipped" | "unavailable" }[] = [];
  let items: EquipmentInstance[] = [];
  if (selection.kind === "items") {
    for (const id of selection.equipmentIds) {
      const item = findItem(state, id);
      if (item === undefined) ineligible.push({ equipmentId: id, reason: "not-found" });
      else if (item.equipped !== null) ineligible.push({ equipmentId: id, reason: "equipped" });
      else items.push(item);
    }
  } else {
    const criteria = selection.kind === "rule" ? selection.rule : mock.rules.find(({ id }) => id === selection.ruleId)?.rule;
    if (criteria === undefined) throw new RuleFailure(404, "Regra de reciclagem inexistente.");
    items = state.inventory.equipment.filter((item) => matches(criteria, item));
  }
  const truncated = items.length > batchLimit;
  const listed = items.slice(0, batchLimit);
  const entries = listed.map((item) => {
    const { base, returned } = dustFor(mock, item);
    return {
      equipmentId: item.id, definitionId: item.definitionId, rarity: item.rarity, slot: item.slot, minimumLevel: item.minimumLevel,
      enhancementLevel: item.enhancementLevel, baseDust: base.toString(), returnedDust: returned.toString(), dust: (base + returned).toString(),
    };
  });
  const total = entries.reduce((sum, entry) => sum + BigInt(entry.dust), 0n);
  return recyclingPreview.parse({
    rulesVersion: "recycling-mock", items: entries, totalDust: total.toString(), ineligible, truncated, batchLimit,
  });
}

class RuleFailure extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

const merchantSellBase = [
  { itemId: "minor-health-potion", priceGold: 8n },
  { itemId: "copper-ore", priceGold: 4n },
  { itemId: "pine-log", priceGold: 4n },
] as const;

function merchantSells(mock: CapitalMock): { itemId: string; priceGold: string }[] {
  return merchantSellBase.map(({ itemId, priceGold }) => ({ itemId, priceGold: (priceGold + mock.bump).toString() }));
}
const merchantBuys = [
  { itemId: "copper-ore", priceGold: "1" },
  { itemId: "pine-log", priceGold: "1" },
  { itemId: "boar-tusk", priceGold: "3" },
  { itemId: "wolf-pelt", priceGold: "3" },
];
const recipeOfferBase = [
  { recipeId: "sew-linen-hood", professionId: "tailoring", minimumLevel: 3, priceGold: 60n },
  { recipeId: "forge-iron-cap", professionId: "blacksmithing", minimumLevel: 4, priceGold: 100n },
  // O conteúdo de profissões do mock não inclui esta receita: a compra é recusada.
  { recipeId: "forge-chainmail-leggings", professionId: "blacksmithing", minimumLevel: 6, priceGold: 150n },
] as const;

function recipeOffers(mock: CapitalMock) {
  return recipeOfferBase.map((offer) => ({ ...offer, priceGold: (offer.priceGold + mock.bump).toString() }));
}

export function capitalOf(state: MockState): CapitalCatalog {
  state.capital ??= emptyCapitalMock();
  const mock = state.capital;
  const learned = state.professions?.learned ?? [];
  const available = new Set(catalogFor(state.professions ?? { levels: {}, learned: [], advanceMs: 0, reservations: {} }).recipes.map(({ id }) => id));
  return capitalCatalog.parse({
    version: "capital-mock",
    gold: state.inventory.gold,
    merchant: {
      sells: merchantSells(mock),
      stackPurchases: merchantBuys,
      equipmentPurchases: state.inventory.equipment.filter(({ equipped }) => equipped === null).map((item) => ({
        equipmentId: item.id, definitionId: item.definitionId, rarity: item.rarity, enhancementLevel: item.enhancementLevel,
        priceGold: (salePrice[item.rarity] * tierMultiplier(item.minimumLevel)).toString(),
      })),
      maxPurchaseQuantity: 999,
    },
    recipeVendor: {
      offers: recipeOffers(mock).map((offer) => ({ ...offer, known: learned.includes(offer.recipeId), available: available.has(offer.recipeId) })),
    },
  });
}

export interface CapitalRequest {
  readonly state: MockState;
  readonly method: string;
  readonly path: string;
  readonly key: string | undefined;
  readonly body: () => unknown;
  /** Equipar ou aprimorar um item equipado encerra expedições e dungeons do personagem (D-319). */
  readonly endCombat: (characterId: string | undefined) => void;
}

/** Atende as rotas do Ferreiro e da Capital; devolve `null` para qualquer outra rota. */
export function handleCapital({ state, method, path, key, body, endCombat }: CapitalRequest): Reply | null {
  if (!path.startsWith("/blacksmith/") && !path.startsWith("/capital")) return null;
  state.capital ??= emptyCapitalMock();
  const mock = state.capital;
  const mutating = method !== "GET" && path !== "/blacksmith/recycling/preview";

  // Mutações com chave: a repetição devolve o mesmo resultado, sem efeito novo (D-313 a D-317).
  const keyed = mutating && method === "POST";
  if (keyed) {
    if (key === undefined) return fail(400, "Dados inválidos.");
    const payload = body();
    mock.requests.push({ path, key, body: payload });
    if (mock.failNext !== undefined) {
      const { status, message } = mock.failNext;
      mock.failNext = undefined;
      return fail(status, message);
    }
    const stored = mock.results[`${path}:${key}`];
    if (stored !== undefined) return stored;
  } else if (mutating) {
    mock.requests.push({ path, key, body: method === "DELETE" ? undefined : body() });
  }

  try {
    const reply = route(mock, state, method, path, body, endCombat);
    if (keyed && key !== undefined && reply !== null && reply.status < 300) mock.results[`${path}:${key}`] = reply;
    return reply;
  } catch (error) {
    if (error instanceof RuleFailure) return fail(error.status, error.message);
    throw error;
  }
}

function route(
  mock: CapitalMock, state: MockState, method: string, path: string, body: () => unknown,
  endCombat: (characterId: string | undefined) => void,
): Reply | null {
  const quote = path.match(/^\/blacksmith\/enhancement\/([^/]+)$/);
  if (method === "GET" && quote) {
    const item = findItem(state, quote[1] ?? "");
    if (item === undefined) throw new RuleFailure(404, "Equipamento indisponível.");
    return { status: 200, body: quoteOf(mock, state, item) };
  }

  if (method === "POST" && path === "/blacksmith/enhancement") {
    const { equipmentId, expectedTargetLevel, expectedGoldCost, expectedDustCost } = enhanceRequest.parse(body());
    const item = findItem(state, equipmentId);
    if (item === undefined) throw new RuleFailure(404, "Equipamento indisponível.");
    const current = quoteOf(mock, state, item);
    if (current.next === null) throw new RuleFailure(409, "O equipamento já está no aprimoramento máximo (+10).");
    if (current.next.targetLevel !== expectedTargetLevel || current.next.goldCost !== expectedGoldCost || current.next.dustCost !== expectedDustCost) {
      throw new RuleFailure(409, "A cotação mudou: confira o novo custo e tente de novo.");
    }
    if (!current.sufficient) throw new RuleFailure(409, "Ouro ou pó de aprimoramento insuficiente.");
    const roll = mock.rolls.shift() ?? 0;
    const success = roll < current.next.successBps;
    const goldCost = BigInt(current.next.goldCost);
    const dustCost = BigInt(current.next.dustCost);
    state.inventory = withStack(withGold(state.inventory, -goldCost), dustItemId, -dustCost);
    const levelAfter = success ? item.enhancementLevel + 1 : item.enhancementLevel;
    if (success) {
      mock.invested[item.id] = (mock.invested[item.id] ?? 0n) + dustCost;
      replaceItem(state, { ...item, enhancementLevel: levelAfter, modifiers: current.next.modifiersAfter });
    }
    if (item.equipped !== null) endCombat(item.equipped.characterId);
    mock.counter += 1;
    return {
      status: 201,
      body: enhancementAttempt.parse({
        id: `019ac9f2-0000-7000-8000-${String(mock.counter).padStart(12, "0")}`, equipmentId, rulesVersion: "enhancement-mock", success, roll,
        successBps: current.next.successBps, levelBefore: item.enhancementLevel, levelAfter,
        goldSpent: goldCost.toString(), dustSpent: dustCost.toString(), createdAt: new Date().toISOString(),
      }),
    };
  }

  if (method === "POST" && path === "/blacksmith/recycling/preview") {
    return { status: 200, body: previewOf(mock, state, recyclingPreviewRequest.parse(body()).selection) };
  }

  if (method === "POST" && path === "/blacksmith/recycling/confirm") {
    const request = recyclingConfirmRequest.parse(body());
    const current = request.rule === undefined ? null : previewOf(mock, state, request.rule);
    const rows = request.equipmentIds.map((id) => ({ id, item: findItem(state, id) }));
    if (rows.some(({ item }) => item === undefined)) throw new RuleFailure(404, "Um dos itens não existe mais. Refaça a prévia.");
    const items = rows.flatMap(({ item }) => (item === undefined ? [] : [item]));
    if (items.some(({ equipped }) => equipped !== null)) throw new RuleFailure(409, "Um dos itens foi equipado. Refaça a prévia.");
    if (current !== null && items.some(({ id }) => !current.items.some(({ equipmentId }) => equipmentId === id))) {
      throw new RuleFailure(409, "Um dos itens deixou de casar com a regra. Refaça a prévia.");
    }
    const entries = items.map((item) => {
      const { base, returned } = dustFor(mock, item);
      return { equipmentId: item.id, dust: base + returned };
    });
    const total = entries.reduce((sum, { dust }) => sum + dust, 0n);
    if (total.toString() !== request.expectedTotalDust) throw new RuleFailure(409, "O pó mudou desde a prévia. Refaça a prévia.");
    const gone = new Set(request.equipmentIds);
    state.inventory = withStack({ ...state.inventory, equipment: state.inventory.equipment.filter(({ id }) => !gone.has(id)) }, dustItemId, total);
    return { status: 200, body: recyclingResult.parse({ items: entries.map(({ equipmentId, dust }) => ({ equipmentId, dust: dust.toString() })), totalDust: total.toString() }) };
  }

  if (path === "/blacksmith/recycling/rules" && method === "GET") {
    return { status: 200, body: recyclingRuleList.parse({ rules: mock.rules, limit: ruleLimit }) };
  }
  if (path === "/blacksmith/recycling/rules" && method === "POST") {
    const request = recyclingRuleRequest.parse(body());
    if (mock.rules.length >= ruleLimit) throw new RuleFailure(409, "Limite de regras de reciclagem atingido.");
    mock.counter += 1;
    const now = new Date().toISOString();
    const created = recyclingRule.parse({
      id: `019ac9f1-0000-7000-8000-${String(mock.counter).padStart(12, "0")}`, name: request.name, rule: request.rule, createdAt: now, updatedAt: now,
    });
    mock.rules = [...mock.rules, created];
    return { status: 201, body: created };
  }
  const ruleId = path.match(/^\/blacksmith\/recycling\/rules\/([^/]+)$/);
  if (ruleId && method === "PUT") {
    const request = recyclingRuleRequest.parse(body());
    const existing = mock.rules.find(({ id }) => id === ruleId[1]);
    if (existing === undefined) throw new RuleFailure(404, "Regra de reciclagem inexistente.");
    const updated = recyclingRule.parse({ ...existing, name: request.name, rule: request.rule, updatedAt: new Date().toISOString() });
    mock.rules = mock.rules.map((rule) => (rule.id === updated.id ? updated : rule));
    return { status: 200, body: updated };
  }
  if (ruleId && method === "DELETE") {
    if (!mock.rules.some(({ id }) => id === ruleId[1])) throw new RuleFailure(404, "Regra de reciclagem inexistente.");
    mock.rules = mock.rules.filter(({ id }) => id !== ruleId[1]);
    return { status: 204 };
  }

  if (method === "GET" && path === "/capital") return { status: 200, body: capitalOf(state) };

  if (method === "POST" && path === "/capital/merchant/purchases") {
    const { itemId, quantity, expectedTotalGold } = merchantPurchaseRequest.parse(body());
    const offer = merchantSells(mock).find((entry) => entry.itemId === itemId);
    if (offer === undefined) throw new RuleFailure(404, "O Mercador não vende este item.");
    const total = BigInt(offer.priceGold) * BigInt(quantity);
    if (total.toString() !== expectedTotalGold) throw new RuleFailure(409, "O preço mudou: confira o novo total e confirme de novo.");
    if (BigInt(state.inventory.gold) < total) throw new RuleFailure(409, "Ouro insuficiente.");
    state.inventory = withStack(withGold(state.inventory, -total), itemId, BigInt(quantity));
    return { status: 200, body: merchantPurchaseResult.parse({ itemId, quantity, totalGold: total.toString(), gold: state.inventory.gold }) };
  }

  if (method === "POST" && path === "/capital/merchant/sales") {
    const request = merchantSaleRequest.parse(body());
    let total = 0n;
    for (const { itemId, quantity } of request.stacks) {
      const price = merchantBuys.find((entry) => entry.itemId === itemId);
      const have = BigInt(state.inventory.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
      if (price === undefined) throw new RuleFailure(404, "O Mercador não compra este item.");
      if (have < BigInt(quantity)) throw new RuleFailure(409, "Quantidade insuficiente no inventário.");
      total += BigInt(price.priceGold) * BigInt(quantity);
    }
    const sold: EquipmentInstance[] = [];
    for (const id of request.equipmentIds) {
      const item = findItem(state, id);
      if (item === undefined) throw new RuleFailure(404, "Equipamento indisponível.");
      if (item.equipped !== null) throw new RuleFailure(409, "Equipamento em uso não pode ser vendido.");
      total += salePrice[item.rarity] * tierMultiplier(item.minimumLevel);
      sold.push(item);
    }
    if (total.toString() !== request.expectedTotalGold) throw new RuleFailure(409, "O preço mudou: confira o novo total e confirme de novo.");
    for (const { itemId, quantity } of request.stacks) state.inventory = withStack(state.inventory, itemId, -BigInt(quantity));
    const gone = new Set(request.equipmentIds);
    state.inventory = withGold({ ...state.inventory, equipment: state.inventory.equipment.filter(({ id }) => !gone.has(id)) }, total);
    return { status: 200, body: merchantSaleResult.parse({ stacks: request.stacks, equipmentIds: request.equipmentIds, totalGold: total.toString(), gold: state.inventory.gold }) };
  }

  if (method === "POST" && path === "/capital/recipe-vendor/purchases") {
    const { recipeId, expectedPriceGold } = recipePurchaseRequest.parse(body());
    const offer = recipeOffers(mock).find((entry) => entry.recipeId === recipeId);
    if (offer === undefined) throw new RuleFailure(404, "O Vendedor de receitas não vende esta receita.");
    if (offer.priceGold !== expectedPriceGold) throw new RuleFailure(409, "O preço mudou: confira o novo valor e confirme de novo.");
    state.professions ??= { levels: {}, learned: [], advanceMs: 0, reservations: {} };
    if (state.professions.learned.includes(recipeId)) throw new RuleFailure(409, "A conta já conhece esta receita.");
    if (!capitalOf(state).recipeVendor.offers.some((entry) => entry.recipeId === recipeId && entry.available)) {
      throw new RuleFailure(409, "Esta receita não está disponível para compra.");
    }
    const price = BigInt(offer.priceGold);
    if (BigInt(state.inventory.gold) < price) throw new RuleFailure(409, "Ouro insuficiente.");
    state.inventory = withGold(state.inventory, -price);
    state.professions.learned = [...state.professions.learned, recipeId];
    return { status: 200, body: recipePurchaseResult.parse({ recipeId, priceGold: offer.priceGold, gold: state.inventory.gold }) };
  }

  void endCombat;
  return null;
}

export type { EquipmentSlot };
