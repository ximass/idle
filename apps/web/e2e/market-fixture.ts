import {
  type EquipmentInstance, type MarketBrowseQuery, marketBrowseQuery, type MarketListing, marketListingRequest, marketPurchaseRequest,
  type MarketTradeEntry,
} from "@medieval-rpg/contracts";
import type { MockState } from "./mock-api";

/**
 * Mercado entre jogadores simulado (M4.03). Espelha os contratos e as mensagens da API; a lógica é mínima (taxa de 5% sobre o
 * total acumulado, custódia, expiração pelo relógio do navegador) e serve para exercitar a interface, não para validar regras.
 */
const feeBps = 500;
const durations = [86_400_000, 259_200_000, 604_800_000];
const hourMs = 3_600_000;
const allClasses: EquipmentInstance["classes"] = ["warrior", "archer", "mage", "rogue", "cleric", "paladin"];

export interface MockListing {
  listing: MarketListing;
  /** Instância em custódia, para devolver ao inventário no cancelamento. */
  instance?: EquipmentInstance;
}

export interface MarketMock {
  listings: MockListing[];
  trades: MarketTradeEntry[];
  /** Mutações recebidas, na ordem, com a chave idempotente enviada. */
  requests: { method: string; path: string; key: string | undefined; body: unknown }[];
  /** Respostas por chave idempotente: repetir a mesma chave devolve a mesma resposta, sem novo efeito. */
  results: Record<string, Reply>;
  /** Itens empilháveis que o servidor já considera anunciados (anúncio que a tela ainda não conhece): a criação responde 409. */
  hiddenDuplicates: string[];
  /** Teto de itens por página; reduzido nos testes de paginação. */
  pageSize: number;
  counter: number;
}

export function emptyMarketMock(): MarketMock {
  return { listings: [], trades: [], requests: [], results: {}, hiddenDuplicates: [], pageSize: 100, counter: 0 };
}

interface Reply {
  readonly status: number;
  readonly body?: unknown;
}

function fail(status: number, message: string): Reply {
  return { status, body: { statusCode: status, message } };
}

export function feeOf(total: bigint): bigint {
  return (total * BigInt(feeBps) + 9_999n) / 10_000n;
}

function fullSale(unit: bigint, quantity: bigint) {
  const total = unit * quantity;
  const fee = feeOf(total);
  return { totalGold: total.toString(), feeGold: fee.toString(), netGold: (total - fee).toString() };
}

function nextId(mock: MarketMock, group: string): string {
  mock.counter += 1;
  return `019ad4${group}-0000-7000-8000-${String(mock.counter).padStart(12, "0")}`;
}

export interface SellerStack {
  readonly id?: string;
  readonly seller: string;
  readonly itemId: string;
  readonly quantity: number;
  readonly unit: number;
  readonly hoursLeft?: number;
}

/** Anúncio de pilha de outro jogador, ou da própria conta quando `seller` é o username dela. */
export function stackListing(mock: MarketMock, input: SellerStack): MockListing {
  const now = Date.now();
  const unit = BigInt(input.unit);
  const quantity = BigInt(input.quantity);
  const expiresAt = new Date(now + (input.hoursLeft ?? 20) * hourMs).toISOString();
  const entry: MockListing = {
    listing: {
      id: input.id ?? nextId(mock, "10"), kind: "stack", seller: { username: input.seller }, itemId: input.itemId, equipment: null,
      quantityListed: quantity.toString(), quantityRemaining: quantity.toString(), quantityReturned: "0", quantitySold: "0",
      unitPriceGold: unit.toString(), feeBps, rulesVersion: "market-mock", fullSale: fullSale(unit, quantity), status: "active",
      expired: (input.hoursLeft ?? 20) <= 0, createdAt: new Date(now - hourMs).toISOString(), expiresAt, closedAt: null,
    },
  };
  mock.listings.push(entry);
  return entry;
}

export interface SellerEquipment {
  readonly id?: string;
  readonly seller: string;
  readonly definitionId: string;
  readonly slot: EquipmentInstance["slot"];
  readonly rarity: EquipmentInstance["rarity"];
  readonly enhancementLevel?: number;
  readonly minimumLevel: number;
  readonly classes?: EquipmentInstance["classes"];
  readonly modifiers?: EquipmentInstance["modifiers"];
  readonly unit: number;
  readonly hoursLeft?: number;
  /** Instância sem definição nesta versão do servidor: os atributos ficam ocultos. */
  readonly unavailable?: boolean;
}

export function equipmentListing(mock: MarketMock, input: SellerEquipment): MockListing {
  const now = Date.now();
  const unit = BigInt(input.unit);
  const level = input.enhancementLevel ?? 0;
  const equipment: MarketListing["equipment"] = input.unavailable === true
    ? {
      id: nextId(mock, "20"), definitionId: input.definitionId, definitionVersion: "inventory-future", rarity: input.rarity,
      enhancementLevel: level, available: false, enhancementRulesVersion: null,
    }
    : {
      id: nextId(mock, "20"), definitionId: input.definitionId, definitionVersion: "inventory-0.1.0-experimental.7", rarity: input.rarity,
      enhancementLevel: level, slot: input.slot, classes: input.classes ?? allClasses, minimumLevel: input.minimumLevel,
      modifiers: input.modifiers ?? [], available: true, enhancementRulesVersion: level > 0 ? "enhancement-mock" : null,
    };
  const hoursLeft = input.hoursLeft ?? 48;
  const entry: MockListing = {
    listing: {
      id: input.id ?? nextId(mock, "11"), kind: "equipment", seller: { username: input.seller }, itemId: null, equipment,
      quantityListed: "1", quantityRemaining: "1", quantityReturned: "0", quantitySold: "0", unitPriceGold: unit.toString(), feeBps,
      rulesVersion: "market-mock", fullSale: fullSale(unit, 1n), status: "active", expired: hoursLeft <= 0,
      createdAt: new Date(now - hourMs).toISOString(), expiresAt: new Date(now + hoursLeft * hourMs).toISOString(), closedAt: null,
    },
  };
  mock.listings.push(entry);
  return entry;
}

function withStack(state: MockState, itemId: string, delta: bigint): void {
  const inventory = state.inventory;
  const current = BigInt(inventory.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
  const next = current + delta;
  const others = inventory.stacks.filter((stack) => stack.itemId !== itemId);
  state.inventory = { ...inventory, stacks: next > 0n ? [...others, { itemId, quantity: next.toString() }] : others };
}

function isExpired(listing: MarketListing): boolean {
  return listing.status === "active" && Date.parse(listing.expiresAt) <= Date.now();
}

/** Anúncio na forma da API: o prazo vencido é refletido em `expired`, como o relógio do servidor faz. */
function view(entry: MockListing): MarketListing {
  return { ...entry.listing, expired: isExpired(entry.listing) };
}

function ownedBy(state: MockState, listing: MarketListing): boolean {
  return listing.seller.username.toLowerCase() === state.account.username.toLowerCase();
}

/** O vendedor muda o preço de um anúncio já listado (simula uma alteração concorrente): o total fixado acompanha. */
export function repriceListing(entry: MockListing, unit: number): void {
  const quantity = BigInt(entry.listing.quantityListed);
  entry.listing = { ...entry.listing, unitPriceGold: String(unit), fullSale: fullSale(BigInt(unit), quantity) };
}

/** Marcas de página: `c<deslocamento>` cabe no formato do cursor do contrato. */
function page<T>(items: readonly T[], cursor: string | undefined, limit: number): { items: T[]; nextCursor: string | null } {
  const start = cursor === undefined ? 0 : Number(cursor.replace(/^c/, ""));
  const slice = items.slice(start, start + limit);
  return { items: slice, nextCursor: start + limit < items.length ? `c${start + limit}` : null };
}

function matches(entry: MockListing, query: MarketBrowseQuery): boolean {
  const { listing } = entry;
  if (query.kind !== undefined && listing.kind !== query.kind) return false;
  if (query.itemId !== undefined && listing.itemId !== query.itemId) return false;
  const { equipment } = listing;
  const hasEquipmentFilter = [query.definitionId, query.slot, query.classId, query.rarity, query.minEnhancement, query.maxEnhancement,
    query.maxRequiredLevel].some((value) => value !== undefined);
  if (hasEquipmentFilter && equipment === null) return false;
  if (equipment === null) return true;
  if (query.definitionId !== undefined && equipment.definitionId !== query.definitionId) return false;
  if (query.rarity !== undefined && equipment.rarity !== query.rarity) return false;
  if (query.minEnhancement !== undefined && equipment.enhancementLevel < query.minEnhancement) return false;
  if (query.maxEnhancement !== undefined && equipment.enhancementLevel > query.maxEnhancement) return false;
  if (!equipment.available) return query.slot === undefined && query.classId === undefined && query.maxRequiredLevel === undefined;
  if (query.slot !== undefined && equipment.slot !== query.slot) return false;
  if (query.classId !== undefined && !equipment.classes.includes(query.classId)) return false;
  if (query.maxRequiredLevel !== undefined && equipment.minimumLevel > query.maxRequiredLevel) return false;
  return true;
}

export interface MarketRequest {
  readonly state: MockState;
  readonly method: string;
  readonly path: string;
  readonly search: URLSearchParams;
  readonly key: string | undefined;
  readonly body: () => unknown;
}

/** Atende as rotas do mercado; devolve `null` para qualquer outra rota. */
export function handleMarket({ state, method, path, search, key, body }: MarketRequest): Reply | null {
  if (!path.startsWith("/market/")) return null;
  state.market ??= emptyMarketMock();
  const mock = state.market;
  const unit = (entry: MockListing) => BigInt(entry.listing.unitPriceGold);

  if (method === "GET" && path === "/market/listings") {
    const parsed = marketBrowseQuery.safeParse(Object.fromEntries(search));
    if (!parsed.success) return fail(400, "Dados inválidos.");
    const found = mock.listings
      .filter((entry) => entry.listing.status === "active" && !isExpired(entry.listing) && matches(entry, parsed.data))
      .toSorted((a, b) => (unit(a) < unit(b) ? -1 : unit(a) > unit(b) ? 1 : a.listing.id.localeCompare(b.listing.id)));
    const limit = Math.min(parsed.data.limit ?? 50, mock.pageSize);
    const { items, nextCursor } = page(found, parsed.data.cursor, limit);
    return {
      status: 200,
      body: {
        listings: items.map((entry) => ({ ...view(entry), own: ownedBy(state, entry.listing) })),
        nextCursor, limit,
      },
    };
  }

  if (method === "GET" && path === "/market/listings/mine") {
    const mine = mock.listings.filter((entry) => ownedBy(state, entry.listing)).map(view);
    const open = mine.filter(({ status }) => status === "active");
    const closed = mine.filter(({ status }) => status !== "active");
    const { items, nextCursor } = page([...open, ...closed], search.get("cursor") ?? undefined, 100);
    return { status: 200, body: { listings: items, nextCursor, limit: 100 } };
  }

  if (method === "GET" && path === "/market/trades") {
    const role = search.get("role");
    const found = mock.trades.filter((trade) => role === null || trade.role === role);
    const limit = Math.min(Number(search.get("limit") ?? 50), mock.pageSize);
    const { items, nextCursor } = page(found, search.get("cursor") ?? undefined, limit);
    return { status: 200, body: { trades: items, nextCursor, limit } };
  }

  if (method !== "POST") return null;
  if (key === undefined) return fail(400, "Dados inválidos.");
  const content = body();
  mock.requests.push({ method, path, key, body: content });
  const saved = mock.results[key];
  if (saved !== undefined) return saved;
  const reply = mutate(state, mock, path, content);
  // Recusas de regra (4xx) não deixam efeito e não fixam a chave; só o sucesso é repetido igual.
  if (reply.status < 300) mock.results[key] = reply;
  return reply;
}

function mutate(state: MockState, mock: MarketMock, path: string, content: unknown): Reply {
  if (path === "/market/listings") return create(state, mock, content);
  const cancel = path.match(/^\/market\/listings\/([^/]+)\/cancel$/);
  if (cancel !== null) return cancelListing(state, mock, cancel[1] ?? "");
  const purchase = path.match(/^\/market\/listings\/([^/]+)\/purchase$/);
  if (purchase !== null) return buy(state, mock, purchase[1] ?? "", content);
  return fail(404, "Rota não simulada.");
}

function create(state: MockState, mock: MarketMock, content: unknown): Reply {
  const parsed = marketListingRequest.safeParse(content);
  if (!parsed.success) return fail(400, "Dados inválidos.");
  const request = parsed.data;
  if (!durations.includes(request.durationMs)) return fail(400, "Duração do anúncio não permitida.");
  const now = Date.now();
  if (request.kind === "stack") {
    const open = mock.listings.some((entry) => ownedBy(state, entry.listing) && entry.listing.itemId === request.itemId && entry.listing.status === "active");
    if (open || mock.hiddenDuplicates.includes(request.itemId)) {
      return fail(409, "Já existe um anúncio deste item. Cancele ou recolha o anúncio atual antes de anunciar de novo.");
    }
    const quantity = BigInt(request.quantity);
    const have = BigInt(state.inventory.stacks.find((stack) => stack.itemId === request.itemId)?.quantity ?? "0");
    if (have < quantity) return fail(409, "Estoque insuficiente.");
    const price = BigInt(request.unitPriceGold);
    withStack(state, request.itemId, -quantity);
    const entry = stackListing(mock, { seller: state.account.username, itemId: request.itemId, quantity: Number(quantity), unit: Number(price) });
    entry.listing = {
      ...entry.listing, quantityListed: quantity.toString(), unitPriceGold: price.toString(), fullSale: fullSale(price, quantity),
      createdAt: new Date(now).toISOString(), expiresAt: new Date(now + request.durationMs).toISOString(),
    };
    return { status: 201, body: view(entry) };
  }
  const instance = state.inventory.equipment.find(({ id }) => id === request.equipmentId);
  if (instance === undefined) return fail(404, "Equipamento indisponível.");
  if (instance.equipped !== null) return fail(409, "Desequipe o equipamento antes de anunciá-lo.");
  const price = BigInt(request.unitPriceGold);
  state.inventory = { ...state.inventory, equipment: state.inventory.equipment.filter(({ id }) => id !== instance.id) };
  const entry = equipmentListing(mock, {
    seller: state.account.username, definitionId: instance.definitionId, slot: instance.slot, rarity: instance.rarity,
    enhancementLevel: instance.enhancementLevel, minimumLevel: instance.minimumLevel, classes: instance.classes, modifiers: instance.modifiers,
    unit: Number(price),
  });
  entry.instance = instance;
  entry.listing = {
    ...entry.listing, fullSale: fullSale(price, 1n), createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + request.durationMs).toISOString(),
  };
  return { status: 201, body: view(entry) };
}

function cancelListing(state: MockState, mock: MarketMock, id: string): Reply {
  const entry = mock.listings.find(({ listing }) => listing.id === id && ownedBy(state, listing));
  if (entry === undefined) return fail(404, "Anúncio indisponível.");
  if (entry.listing.status !== "active") return fail(409, "Este anúncio já foi encerrado.");
  const expired = isExpired(entry.listing);
  const returned = BigInt(entry.listing.quantityRemaining);
  if (entry.listing.kind === "stack" && entry.listing.itemId !== null) withStack(state, entry.listing.itemId, returned);
  if (entry.instance !== undefined) state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, entry.instance] };
  entry.listing = {
    ...entry.listing, status: expired ? "reclaimed" : "cancelled", closedAt: new Date().toISOString(), quantityRemaining: "0",
    quantityReturned: returned.toString(),
  };
  return { status: 200, body: view(entry) };
}

function buy(state: MockState, mock: MarketMock, id: string, content: unknown): Reply {
  const parsed = marketPurchaseRequest.safeParse(content);
  if (!parsed.success) return fail(400, "Dados inválidos.");
  const entry = mock.listings.find(({ listing }) => listing.id === id);
  if (entry === undefined) return fail(404, "Anúncio indisponível.");
  const { listing } = entry;
  const quantity = BigInt(parsed.data.quantity);
  if (listing.kind === "equipment" && quantity !== 1n) return fail(400, "Equipamento é vendido em uma unidade.");
  if (ownedBy(state, entry.listing)) return fail(409, "Não é possível comprar o próprio anúncio.");
  if (listing.status !== "active") return fail(409, "Anúncio encerrado.");
  if (isExpired(listing)) return fail(409, "Anúncio expirado.");
  if (quantity > BigInt(listing.quantityRemaining)) return fail(409, "Quantidade acima do restante do anúncio.");
  const price = BigInt(listing.unitPriceGold);
  if (BigInt(parsed.data.expectedUnitPriceGold) !== price) return fail(409, "O preço mudou; confira a compra novamente.");
  const total = price * quantity;
  if (BigInt(state.inventory.gold) < total) return fail(409, "Ouro insuficiente.");

  const before = BigInt(listing.quantitySold) * price;
  const fee = feeOf(before + total) - feeOf(before);
  const remaining = BigInt(listing.quantityRemaining) - quantity;
  entry.listing = {
    ...listing, quantitySold: (BigInt(listing.quantitySold) + quantity).toString(),
    quantityRemaining: remaining.toString(), status: remaining === 0n ? "sold" : "active",
    closedAt: remaining === 0n ? new Date().toISOString() : null,
  };
  state.inventory = { ...state.inventory, gold: (BigInt(state.inventory.gold) - total).toString() };
  if (listing.kind === "stack" && listing.itemId !== null) withStack(state, listing.itemId, quantity);
  if (entry.instance !== undefined) {
    state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, { ...entry.instance, equipped: null }] };
  } else if (listing.equipment?.available === true) {
    const { available: _available, enhancementRulesVersion: _version, ...instance } = listing.equipment;
    state.inventory = { ...state.inventory, equipment: [...state.inventory.equipment, { ...instance, equipped: null }] };
  }
  const trade = {
    id: nextId(mock, "30"), listingId: listing.id, quantity: quantity.toString(), unitPriceGold: price.toString(), totalGold: total.toString(),
    feeGold: fee.toString(), netGold: (total - fee).toString(), createdAt: new Date().toISOString(),
  };
  mock.trades.unshift({
    ...trade, role: "buyer", counterparty: { username: listing.seller.username }, kind: listing.kind, itemId: listing.itemId,
    equipment: listing.equipment === null ? null : {
      definitionId: listing.equipment.definitionId, rarity: listing.equipment.rarity, enhancementLevel: listing.equipment.enhancementLevel,
    },
  });
  return { status: 200, body: { trade, listing: view(entry), gold: state.inventory.gold } };
}
