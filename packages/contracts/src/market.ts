import { z } from "zod";
import { decimalString, entityId } from "./common.js";
import { classId, equipmentSlot } from "./characters.js";
import { ENHANCEMENT_MAX_LEVEL, equipmentInstance, equipmentRarity, unavailableEquipment } from "./inventory.js";

const maxQuantity = 9_223_372_036_854_775_807n;

/** Itens por página de `GET /market/listings/mine` (experimental). */
export const marketMineLimit = 100;

/** Quantidade ou preço positivo em string decimal canônica, dentro do limite de armazenamento (bigint do PostgreSQL). */
const positiveAmount = z.string().refine((value) => /^[1-9][0-9]*$/.test(value) && BigInt(value) <= maxQuantity);

/** Duração em milissegundos; o servidor confere contra as durações das regras do mercado (D-323). */
const durationMs = z.int().positive();

export const marketListingKind = z.enum(["stack", "equipment"]);
/** `active` inclui o anúncio expirado ainda não recolhido (ver `expired`). */
export const marketListingStatus = z.enum(["active", "sold", "cancelled", "reclaimed"]);

/**
 * Novo anúncio a preço fixo (D-322). O preço é por unidade, em ouro inteiro. Equipamento é sempre uma unidade; pilhas
 * podem ser compradas em parte. O servidor confere preço mínimo, estoque, duração e se o item está desequipado.
 */
export const marketListingRequest = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("stack"),
    itemId: z.string().min(1).max(128),
    quantity: positiveAmount,
    unitPriceGold: positiveAmount,
    durationMs,
  }),
  z.strictObject({
    kind: z.literal("equipment"),
    equipmentId: entityId,
    unitPriceGold: positiveAmount,
    durationMs,
  }),
]);

/** Equipamento em custódia, com a mesma projeção do inventário e as versões que resolvem os atributos. */
export const marketEquipment = equipmentInstance.omit({ equipped: true }).extend({
  available: z.literal(true),
  /** Versão das regras de aprimoramento da instância (nula em +0). */
  enhancementRulesVersion: z.string().nullable(),
});

/** Instância cuja definição ou versões não constam nesta versão do servidor: visível, mas sem atributos. */
export const marketUnavailableEquipment = unavailableEquipment.omit({ equipped: true }).extend({
  available: z.literal(false),
  enhancementRulesVersion: z.string().nullable(),
});

/** Valores do anúncio inteiro vendido de uma vez: o total, a taxa de D-321 e o líquido do vendedor. */
export const marketFullSale = z.object({ totalGold: decimalString, feeGold: decimalString, netGold: decimalString });

export const marketListing = z.object({
  id: z.uuidv7(),
  kind: marketListingKind,
  seller: z.object({ username: z.string() }),
  /** Pilha anunciada; nulo em equipamentos. */
  itemId: z.string().nullable(),
  /** Instância anunciada; nulo em pilhas. */
  equipment: z.discriminatedUnion("available", [marketEquipment, marketUnavailableEquipment]).nullable(),
  quantityListed: decimalString,
  /** Ainda em custódia e à venda; zero depois de encerrado. */
  quantityRemaining: decimalString,
  /** Devolvida ao vendedor no cancelamento ou recolhimento. */
  quantityReturned: decimalString,
  quantitySold: decimalString,
  unitPriceGold: decimalString,
  /** Taxa fixada na criação, em BPS (10.000 = 100%). */
  feeBps: z.int().min(0).max(10_000),
  rulesVersion: z.string(),
  fullSale: marketFullSale,
  status: marketListingStatus,
  /** O prazo venceu segundo o relógio do servidor: não pode ser comprado e aguarda o recolhimento (D-323). */
  expired: z.boolean(),
  createdAt: z.iso.datetime(),
  expiresAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
});

/** Cursor opaco da paginação de `GET /market/listings/mine`. */
export const marketCursor = z.string().min(1).max(256).regex(/^[A-Za-z0-9_-]+$/);

export const marketMineQuery = z.strictObject({
  limit: z.coerce.number().int().min(1).max(marketMineLimit).optional(),
  cursor: marketCursor.optional(),
});

export const marketMineList = z.object({
  listings: z.array(marketListing),
  /** Cursor da próxima página, ou `null` ao fim. */
  nextCursor: marketCursor.nullable(),
  limit: z.int().positive(),
});

/** Itens por página de `GET /market/listings` e `GET /market/trades`: padrão e teto (experimental). */
export const marketBrowseDefaultLimit = 50;
export const marketBrowseMaxLimit = 100;

/** Inteiro decimal sem sinal, expoente ou espaços, como chega na query string. */
const queryInt = (min: number, max: number) => z.string().regex(/^[0-9]{1,6}$/).transform(Number).pipe(z.int().min(min).max(max));

const pageLimit = queryInt(1, marketBrowseMaxLimit).optional();

/**
 * Busca de anúncios compráveis. Todos os filtros são opcionais e se combinam por E. `itemId` vale só para pilhas; `definitionId`,
 * `slot`, `classId` (já com o compartilhamento de D-311), `rarity`, `minEnhancement`, `maxEnhancement` e `maxRequiredLevel` só para
 * equipamentos. Combinar um filtro de pilha com um de equipamento, ou `kind` com o filtro do outro tipo, é recusado com 400.
 */
export const marketBrowseQuery = z.strictObject({
  kind: marketListingKind.optional(),
  itemId: z.string().min(1).max(128).optional(),
  definitionId: z.string().min(1).max(128).optional(),
  slot: equipmentSlot.optional(),
  classId: classId.optional(),
  rarity: equipmentRarity.optional(),
  minEnhancement: queryInt(0, ENHANCEMENT_MAX_LEVEL).optional(),
  maxEnhancement: queryInt(0, ENHANCEMENT_MAX_LEVEL).optional(),
  maxRequiredLevel: queryInt(1, 1_000).optional(),
  limit: pageLimit,
  cursor: marketCursor.optional(),
}).superRefine((query, context) => {
  const equipmentFilters = [query.definitionId, query.slot, query.classId, query.rarity, query.minEnhancement, query.maxEnhancement,
    query.maxRequiredLevel].some((value) => value !== undefined);
  const conflicting = query.kind === "stack" ? equipmentFilters : query.kind === "equipment" ? query.itemId !== undefined
    : query.itemId !== undefined && equipmentFilters;
  if (conflicting) context.addIssue({ code: "custom", message: "Filtros de pilha e de equipamento não se combinam." });
  if (query.minEnhancement !== undefined && query.maxEnhancement !== undefined && query.minEnhancement > query.maxEnhancement) {
    context.addIssue({ code: "custom", message: "minEnhancement não pode superar maxEnhancement." });
  }
});

/** Anúncio da busca; `own` marca os da própria conta, que não podem ser comprados por ela (D-325). */
export const marketBrowseListing = marketListing.extend({ own: z.boolean() });

export const marketBrowseList = z.object({
  /** Do menor preço unitário ao maior; empates pelo ID do anúncio, que é UUID v7 e portanto segue a ordem de criação. */
  listings: z.array(marketBrowseListing),
  /** Cursor da próxima página, ou `null` ao fim. */
  nextCursor: marketCursor.nullable(),
  limit: z.int().positive(),
});

export const marketListingParams = z.strictObject({ id: entityId });

/**
 * Compra, total ou parcial, de um anúncio (D-322). `expectedUnitPriceGold` é o preço por unidade que o jogador viu; qualquer
 * diferença com o preço do anúncio recusa com `409`, sem efeito. Equipamento só admite a quantidade "1".
 */
export const marketPurchaseRequest = z.strictObject({
  quantity: positiveAmount,
  expectedUnitPriceGold: positiveAmount,
});

/** Compra registrada: o comprador pagou `totalGold`, o vendedor recebeu `netGold` e a taxa saiu da economia (D-321). */
export const marketTrade = z.object({
  id: z.uuidv7(),
  listingId: z.uuidv7(),
  quantity: decimalString,
  unitPriceGold: decimalString,
  totalGold: decimalString,
  feeGold: decimalString,
  netGold: decimalString,
  createdAt: z.iso.datetime(),
});

export const marketTradeRole = z.enum(["buyer", "seller"]);

export const marketTradesQuery = z.strictObject({
  role: marketTradeRole.optional(),
  limit: pageLimit,
  cursor: marketCursor.optional(),
});

/** Compra do histórico da conta, vista de um dos lados. A contraparte é identificada só pelo username (D-325, D-327). */
export const marketTradeEntry = marketTrade.extend({
  role: marketTradeRole,
  counterparty: z.object({ username: z.string() }),
  kind: marketListingKind,
  /** Pilha negociada; nulo em equipamentos. */
  itemId: z.string().nullable(),
  /** Equipamento negociado, no estado congelado no anúncio (raridade e aprimoramento de quando foi anunciado). */
  equipment: z.object({
    definitionId: z.string(), rarity: equipmentRarity, enhancementLevel: z.int().min(0).max(ENHANCEMENT_MAX_LEVEL),
  }).nullable(),
});

export const marketTradesList = z.object({
  trades: z.array(marketTradeEntry),
  nextCursor: marketCursor.nullable(),
  limit: z.int().positive(),
});

export const marketPurchaseResult = z.object({
  trade: marketTrade,
  /** Estado atual do anúncio (em uma repetição idempotente, o de agora, não o do instante da compra). */
  listing: marketListing,
  /** Saldo de ouro do comprador logo depois desta compra. */
  gold: decimalString,
});

export type MarketListingRequest = z.infer<typeof marketListingRequest>;
export type MarketListing = z.infer<typeof marketListing>;
export type MarketMineList = z.infer<typeof marketMineList>;
export type MarketBrowseQuery = z.infer<typeof marketBrowseQuery>;
export type MarketBrowseListing = z.infer<typeof marketBrowseListing>;
export type MarketBrowseList = z.infer<typeof marketBrowseList>;
export type MarketTradesQuery = z.infer<typeof marketTradesQuery>;
export type MarketTradeEntry = z.infer<typeof marketTradeEntry>;
export type MarketTradesList = z.infer<typeof marketTradesList>;
export type MarketEquipment = z.infer<typeof marketEquipment>;
export type MarketUnavailableEquipment = z.infer<typeof marketUnavailableEquipment>;
export type MarketPurchaseRequest = z.infer<typeof marketPurchaseRequest>;
export type MarketTrade = z.infer<typeof marketTrade>;
export type MarketPurchaseResult = z.infer<typeof marketPurchaseResult>;
