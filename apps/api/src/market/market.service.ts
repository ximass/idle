import {
  type MarketBrowseList, type MarketBrowseQuery, type MarketListing, type MarketListingRequest, type MarketMineList,
  type MarketPurchaseRequest, type MarketPurchaseResult, type MarketTradeEntry, type MarketTradesList, type MarketTradesQuery,
  marketBrowseDefaultLimit, marketMineLimit,
} from "@medieval-rpg/contracts";
import { currentInventoryContent } from "@medieval-rpg/game-content";
import { calculateMarketListingExpiry, MarketLimitError, quoteMarketPurchase } from "@medieval-rpg/game-engine";
import { BadRequestException, ConflictException, NotFoundException } from "@nestjs/common";
import { and, desc, eq, inArray, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { DatabaseService, DatabaseTransaction } from "../db/database.service.js";
import {
  accounts, equipmentInstances, inventoryMovements, marketListings, marketTrades, walletTransactions,
} from "../db/schema.js";
import { applyStackDelta, applyWalletDelta, readGoldBalance, readStackQuantity } from "../economy/asset-changes.js";
import { claimEconomyOperation, lockEconomyAccount } from "../economy/economy-operation.js";
import { equipmentDefinition, instanceModifiers } from "../economy/equipment-definition.js";
import { describeEquipment } from "../economy/inventory-equipment.js";
import { readEquipmentAssignment } from "../economy/owned-equipment.js";
import { matchingDefinitionIds } from "./market-filters.js";
import { currentMarketRules, marketRulesFor } from "./market-rules.js";

const readOnly = { isolationLevel: "repeatable read", accessMode: "read only" } as const;

type ListingRow = typeof marketListings.$inferSelect;
type Executor = Pick<DatabaseTransaction, "select">;
type ListingEquipment = NonNullable<MarketListing["equipment"]>;

/** Anúncio com o username público do vendedor (D-325). */
interface ListingView {
  readonly row: ListingRow;
  readonly username: string;
}

/** Posição de uma página de "meus anúncios": abertos antes dos encerrados, do mais novo ao mais antigo. */
// O instante precisa caber em `Date` (até 8,64 × 10¹⁵ ms); acima disso `toISOString` lançaria e a resposta seria 500.
const maxDateMs = 8_640_000_000_000_000;
const cursorSchema = z.strictObject({ closed: z.boolean(), createdAtMs: z.int().nonnegative().max(maxDateMs), id: z.uuidv7() });
type Cursor = z.infer<typeof cursorSchema>;

function encodeCursor({ closed, createdAtMs, id }: Cursor): string {
  return Buffer.from(`${closed ? 1 : 0}.${createdAtMs}.${id}`).toString("base64url");
}

function decodeCursor(value: string): Cursor {
  const [closed, createdAtMs, id, ...rest] = Buffer.from(value, "base64url").toString("utf8").split(".");
  const parsed = cursorSchema.safeParse({ closed: closed === "1" ? true : closed === "0" ? false : undefined, createdAtMs: Number(createdAtMs), id });
  if (!parsed.success || rest.length > 0) throw new BadRequestException("Cursor inválido.");
  return parsed.data;
}

/** Posição de uma página da busca: preço unitário e ID do anúncio (UUID v7, que segue a ordem de criação). */
const browseCursorSchema = z.strictObject({ unitPriceGold: z.string().regex(/^[1-9][0-9]{0,18}$/), id: z.uuidv7() });
type BrowseCursor = z.infer<typeof browseCursorSchema>;

function encodeBrowseCursor({ unitPriceGold, id }: BrowseCursor): string {
  return Buffer.from(`${unitPriceGold}.${id}`).toString("base64url");
}

function decodeBrowseCursor(value: string): BrowseCursor {
  const [unitPriceGold, id, ...rest] = Buffer.from(value, "base64url").toString("utf8").split(".");
  const parsed = browseCursorSchema.safeParse({ unitPriceGold, id });
  if (!parsed.success || rest.length > 0 || BigInt(parsed.data.unitPriceGold) > 9_223_372_036_854_775_807n) {
    throw new BadRequestException("Cursor inválido.");
  }
  return parsed.data;
}

/** Posição de uma página do histórico: instante da compra (ms) e ID, do mais novo ao mais antigo. */
const tradeCursorSchema = z.strictObject({ createdAtMs: z.int().nonnegative(), id: z.uuidv7() });
type TradeCursor = z.infer<typeof tradeCursorSchema>;

function encodeTradeCursor({ createdAtMs, id }: TradeCursor): string {
  return Buffer.from(`${createdAtMs}.${id}`).toString("base64url");
}

function decodeTradeCursor(value: string): TradeCursor {
  const [createdAtMs, id, ...rest] = Buffer.from(value, "base64url").toString("utf8").split(".");
  const parsed = tradeCursorSchema.safeParse({ createdAtMs: /^[0-9]{1,15}$/.test(createdAtMs ?? "") ? Number(createdAtMs) : undefined, id });
  if (!parsed.success || rest.length > 0) throw new BadRequestException("Cursor inválido.");
  return parsed.data;
}

const closedFlag = sql`(${marketListings.status} <> 'active')`;

/** Anúncio que o relógio do servidor já venceu e continua aguardando o recolhimento (D-323). */
function isExpired(row: Pick<ListingRow, "status" | "expiresAt">, nowMs: number): boolean {
  return row.status === "active" && nowMs >= row.expiresAt.getTime();
}

/**
 * Projeção pública do equipamento anunciado: a do inventário (`describeEquipment`, sem `equipped`), calculada só do retrato
 * congelado no anúncio ao criá-lo. Nunca lê a instância viva, que pode ter mudado de dono e de nível ou ter sido destruída.
 */
function describeListedEquipment(row: ListingRow): ListingEquipment | null {
  if (row.kind !== "equipment") return null;
  const { equipmentId, equipmentDefinitionId, equipmentDefinitionVersion, equipmentRarity, equipmentEnhancementLevel } = row;
  if (
    equipmentId === null || equipmentDefinitionId === null || equipmentDefinitionVersion === null || equipmentRarity === null
    || equipmentEnhancementLevel === null
  ) throw new Error("Anúncio de equipamento sem retrato.");
  const enhancementRulesVersion = row.equipmentEnhancementRulesVersion;
  const described = describeEquipment([{
    id: equipmentId, definitionId: equipmentDefinitionId, definitionVersion: equipmentDefinitionVersion, rarity: equipmentRarity,
    enhancementLevel: equipmentEnhancementLevel, enhancementRulesVersion, equipped: null,
  }]);
  const [available] = described.equipment;
  if (available !== undefined) {
    const { equipped: _equipped, ...item } = available;
    return { ...item, available: true, enhancementRulesVersion };
  }
  const [unavailable] = described.unavailableEquipment;
  if (unavailable === undefined) throw new Error("Falha ao descrever o equipamento anunciado.");
  const { equipped: _equipped, ...item } = unavailable;
  return { ...item, available: false, enhancementRulesVersion };
}

/**
 * Valores do anúncio vendido por inteiro. O anúncio foi validado nas regras da versão gravada nele ao ser criado; aqui só a
 * conta da taxa importa, então o piso do preço é o próprio preço do anúncio.
 */
function fullSale(row: ListingRow) {
  const quote = quoteMarketPurchase({ minUnitPriceGold: row.unitPriceGold }, {
    unitPriceGold: row.unitPriceGold, quantity: row.quantityListed, soldQuantity: 0n,
    listedQuantity: row.quantityListed, feeBps: row.feeBps,
  });
  return { totalGold: quote.totalGold.toString(), feeGold: quote.feeGold.toString(), netGold: quote.netGold.toString() };
}

function describeListings(views: readonly ListingView[], nowMs: number): MarketListing[] {
  return views.map(({ row, username }) => {
    return {
      id: row.id, kind: row.kind, seller: { username }, itemId: row.itemId, equipment: describeListedEquipment(row),
      quantityListed: row.quantityListed.toString(), quantityRemaining: row.quantityRemaining.toString(),
      quantityReturned: row.quantityReturned.toString(),
      quantitySold: (row.quantityListed - row.quantityRemaining - row.quantityReturned).toString(),
      unitPriceGold: row.unitPriceGold.toString(), feeBps: row.feeBps, rulesVersion: row.rulesVersion, fullSale: fullSale(row),
      status: row.status, expired: isExpired(row, nowMs), createdAt: row.createdAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(), closedAt: row.closedAt?.toISOString() ?? null,
    };
  });
}

function listingViews(executor: Executor) {
  return executor.select({ row: marketListings, username: accounts.username }).from(marketListings)
    .innerJoin(accounts, eq(accounts.id, marketListings.sellerAccountId));
}

/** Preço e quantidade conferidos pelo motor com o piso das regras e o limite de armazenamento do acumulado. */
function requireQuotable(unitPriceGold: bigint, quantity: bigint, feeBps: number): void {
  try {
    quoteMarketPurchase(currentMarketRules, { unitPriceGold, quantity, soldQuantity: 0n, listedQuantity: quantity, feeBps });
  } catch (error) {
    if (error instanceof MarketLimitError) throw new BadRequestException("O valor total do anúncio excede o limite permitido.");
    if (error instanceof RangeError) throw new BadRequestException("Preço ou quantidade fora das regras do mercado.");
    throw error;
  }
}

/**
 * Mercado entre jogadores (M4.03, D-320 a D-327): anunciar, cancelar ou recolher, comprar e listar os anúncios da conta.
 * Todo item anunciado vive em custódia (pilha em `quantity_remaining`, instância com `custody_listing_id`) até o encerramento.
 * Ordem de locks: contas (`lockEconomyAccount`; na compra, as duas em ordem crescente de UUID), reserva da operação,
 * anúncio `FOR UPDATE` e instância.
 */
export class MarketService {
  constructor(private readonly database: DatabaseService, private readonly now: () => number) {}

  create(accountId: string, input: MarketListingRequest & { operationKey: string }): Promise<MarketListing> {
    const rules = currentMarketRules;
    const unitPrice = BigInt(input.unitPriceGold);
    const quantity = input.kind === "stack" ? BigInt(input.quantity) : 1n;
    if (!rules.listingDurationsMs.includes(input.durationMs)) throw new BadRequestException("Duração do anúncio não permitida.");
    requireQuotable(unitPrice, quantity, rules.feeBps);
    if (input.kind === "stack" && !currentInventoryContent.stackIds.includes(input.itemId)) {
      throw new NotFoundException("Item indisponível para anúncio.");
    }
    const subject = input.kind === "stack" ? { itemId: input.itemId, quantity: quantity.toString() } : { equipmentId: input.equipmentId };

    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "market-list", operationKey: input.operationKey, reason: "market-list",
        payload: { kind: input.kind, ...subject, unitPriceGold: unitPrice.toString(), durationMs: input.durationMs },
      });
      if (operation.repeated) return this.readOne(tx, marketListings.openOperationId, operation.id);

      const createdAtMs = this.now();
      const base = {
        sellerAccountId: accountId, quantityListed: quantity, quantityRemaining: quantity, unitPriceGold: unitPrice,
        feeBps: rules.feeBps, rulesVersion: rules.version, createdAt: new Date(createdAtMs),
        expiresAt: new Date(calculateMarketListingExpiry(rules, createdAtMs, input.durationMs)), openOperationId: operation.id,
      };

      if (input.kind === "stack") {
        const [open] = await tx.select({ id: marketListings.id }).from(marketListings).where(and(
          eq(marketListings.sellerAccountId, accountId), eq(marketListings.itemId, input.itemId),
          eq(marketListings.kind, "stack"), eq(marketListings.status, "active"),
        ));
        if (open !== undefined) {
          throw new ConflictException("Já existe um anúncio deste item. Cancele ou recolha o anúncio atual antes de anunciar de novo.");
        }
        if (await readStackQuantity(tx, accountId, input.itemId) < quantity) throw new ConflictException("Estoque insuficiente.");
        const [listing] = await tx.insert(marketListings).values({ ...base, kind: "stack", itemId: input.itemId }).returning();
        if (listing === undefined) throw new Error("Falha ao registrar o anúncio.");
        await applyStackDelta(tx, accountId, operation.id, input.itemId, -quantity);
        return this.readOne(tx, marketListings.id, listing.id);
      }

      const [instance] = await tx.select().from(equipmentInstances).where(and(
        eq(equipmentInstances.id, input.equipmentId), eq(equipmentInstances.accountId, accountId),
      )).for("update");
      if (instance === undefined) {
        const [listed] = await tx.select({ id: marketListings.id }).from(marketListings).where(and(
          eq(marketListings.equipmentId, input.equipmentId), eq(marketListings.sellerAccountId, accountId),
          eq(marketListings.status, "active"),
        ));
        if (listed !== undefined) throw new ConflictException("Este equipamento já está anunciado.");
        throw new NotFoundException("Equipamento indisponível.");
      }
      if (await readEquipmentAssignment(tx, accountId, instance.id) !== undefined) {
        throw new ConflictException("Desequipe o equipamento antes de anunciá-lo.");
      }
      if (equipmentDefinition(instance) === undefined || instanceModifiers(instance) === undefined) {
        throw new ConflictException("Definição do equipamento indisponível.");
      }
      // A custódia torna a instância imutável até o encerramento, então este retrato é o que o anúncio sempre mostrará.
      const [listing] = await tx.insert(marketListings).values({
        ...base, kind: "equipment", equipmentId: instance.id, equipmentDefinitionId: instance.definitionId,
        equipmentDefinitionVersion: instance.definitionVersion, equipmentRarity: instance.rarity,
        equipmentEnhancementLevel: instance.enhancementLevel, equipmentEnhancementRulesVersion: instance.enhancementRulesVersion,
      }).returning();
      if (listing === undefined) throw new Error("Falha ao registrar o anúncio.");
      await tx.update(equipmentInstances).set({ accountId: null, custodyListingId: listing.id })
        .where(and(eq(equipmentInstances.id, instance.id), eq(equipmentInstances.accountId, accountId)));
      await tx.insert(inventoryMovements).values({ operationId: operation.id, kind: "escrow", equipmentId: instance.id });
      return this.readOne(tx, marketListings.id, listing.id);
    });
  }

  /**
   * Cancela o anúncio no prazo (`cancelled`) ou recolhe o vencido (`reclaimed`, D-323) e devolve exatamente o restante à
   * conta. Só o vendedor enxerga o anúncio; outra conta recebe 404. A expiração usa o relógio do servidor.
   */
  cancel(accountId: string, listingId: string, operationKey: string): Promise<MarketListing> {
    return this.database.db.transaction(async (tx) => {
      await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId, kind: "market-cancel", operationKey, reason: "market-cancel", payload: { listingId },
      });
      if (operation.repeated) return this.readOne(tx, marketListings.closeOperationId, operation.id);

      const [listing] = await tx.select().from(marketListings)
        .where(and(eq(marketListings.id, listingId), eq(marketListings.sellerAccountId, accountId))).for("update");
      if (listing === undefined) throw new NotFoundException("Anúncio indisponível.");
      if (listing.status !== "active") throw new ConflictException("Este anúncio já foi encerrado.");

      const nowMs = this.now();
      const returned = listing.quantityRemaining;
      if (listing.kind === "stack") {
        if (listing.itemId === null) throw new Error("Anúncio de pilha sem item.");
        await applyStackDelta(tx, accountId, operation.id, listing.itemId, returned);
      } else {
        const [instance] = await tx.select({ id: equipmentInstances.id }).from(equipmentInstances)
          .where(eq(equipmentInstances.custodyListingId, listing.id)).for("update");
        if (instance === undefined) throw new Error("Instância em custódia ausente.");
        await tx.update(equipmentInstances).set({ accountId, custodyListingId: null }).where(eq(equipmentInstances.id, instance.id));
        await tx.insert(inventoryMovements).values({ operationId: operation.id, kind: "release", equipmentId: instance.id });
      }
      await tx.update(marketListings).set({
        status: isExpired(listing, nowMs) ? "reclaimed" : "cancelled", closedAt: new Date(nowMs), closeOperationId: operation.id,
        quantityRemaining: 0n, quantityReturned: returned,
      }).where(eq(marketListings.id, listing.id));
      return this.readOne(tx, marketListings.id, listing.id);
    });
  }

  /**
   * Compra, total ou parcial, de um anúncio (D-322, D-325, D-326). Debita o comprador, credita o vendedor com o líquido, entrega
   * o item e grava a compra numa só transação. A taxa de D-321 sai da economia e fica em `market_trades.fee_gold`. O vendedor é
   * imutável, então a leitura inicial sem lock basta para travar as duas contas em ordem crescente de UUID: duas contas que
   * compram uma da outra ao mesmo tempo nunca se bloqueiam em ciclo. A operação `market-buy` do comprador leva a chave do
   * cliente; a `market-sale` do vendedor leva o ID da compra, gerado na transação, que é tudo ou nada. Regras e taxa são as
   * gravadas no anúncio, nunca as vigentes. Toda recusa é um 409 sem efeito, pois a transação inteira é desfeita.
   */
  async purchase(
    buyerId: string, listingId: string, input: MarketPurchaseRequest & { operationKey: string },
  ): Promise<MarketPurchaseResult> {
    const quantity = BigInt(input.quantity);
    const [seen] = await this.database.db.select({ sellerAccountId: marketListings.sellerAccountId, kind: marketListings.kind })
      .from(marketListings).where(eq(marketListings.id, listingId));
    if (seen === undefined) throw new NotFoundException("Anúncio indisponível.");
    if (seen.kind === "equipment" && quantity !== 1n) throw new BadRequestException("Equipamento é vendido em uma unidade.");
    const sellerId = seen.sellerAccountId;
    if (sellerId === buyerId) throw new ConflictException("Não é possível comprar o próprio anúncio.");

    return this.database.db.transaction(async (tx) => {
      for (const accountId of [buyerId, sellerId].toSorted()) await lockEconomyAccount(tx, accountId);
      const operation = await claimEconomyOperation(tx, {
        accountId: buyerId, kind: "market-buy", operationKey: input.operationKey, reason: "market-buy",
        payload: { listingId, quantity: input.quantity, expectedUnitPriceGold: input.expectedUnitPriceGold },
      });
      if (operation.repeated) return this.readPurchase(tx, operation.id);

      const [listing] = await tx.select().from(marketListings).where(eq(marketListings.id, listingId)).for("update");
      if (listing === undefined) throw new NotFoundException("Anúncio indisponível.");
      const nowMs = this.now();
      if (listing.status !== "active") throw new ConflictException("Anúncio encerrado.");
      if (isExpired(listing, nowMs)) throw new ConflictException("Anúncio expirado.");
      if (quantity > listing.quantityRemaining) throw new ConflictException("Quantidade acima do restante do anúncio.");
      if (listing.unitPriceGold.toString() !== input.expectedUnitPriceGold) {
        throw new ConflictException("O preço mudou; confira a compra novamente.");
      }
      const rules = marketRulesFor(listing.rulesVersion);
      if (rules === undefined) throw new ConflictException("As regras deste anúncio não estão disponíveis nesta versão do servidor.");

      let quote: ReturnType<typeof quoteMarketPurchase>;
      try {
        quote = quoteMarketPurchase(rules, {
          unitPriceGold: listing.unitPriceGold, quantity, soldQuantity: listing.quantityListed - listing.quantityRemaining,
          listedQuantity: listing.quantityListed, feeBps: listing.feeBps,
        });
      } catch (error) {
        if (error instanceof RangeError) throw new ConflictException("Compra fora das regras do anúncio.");
        throw error;
      }
      if (await readGoldBalance(tx, buyerId) < quote.totalGold) throw new ConflictException("Ouro insuficiente.");
      await applyWalletDelta(tx, buyerId, operation.id, -quote.totalGold);

      const [generated] = (await tx.execute(sql`select uuidv7() as id`)).rows;
      const tradeId = z.object({ id: z.uuidv7() }).parse(generated).id;
      const sale = await claimEconomyOperation(tx, {
        accountId: sellerId, kind: "market-sale", operationKey: tradeId, reason: "market-sale",
        payload: { listingId, buyerOperationId: operation.id },
      });
      // `wallet_transactions` não admite movimento zero: líquido nulo (preço 1, taxa arredondada para cima) só registra a operação.
      if (quote.netGold > 0n) await applyWalletDelta(tx, sellerId, sale.id, quote.netGold);

      if (listing.kind === "stack") {
        if (listing.itemId === null) throw new Error("Anúncio de pilha sem item.");
        await applyStackDelta(tx, buyerId, operation.id, listing.itemId, quantity);
      } else {
        const [instance] = await tx.select({ id: equipmentInstances.id }).from(equipmentInstances)
          .where(eq(equipmentInstances.custodyListingId, listing.id)).for("update");
        if (instance === undefined) throw new Error("Instância em custódia ausente.");
        await tx.update(equipmentInstances).set({ accountId: buyerId, custodyListingId: null }).where(eq(equipmentInstances.id, instance.id));
        await tx.insert(inventoryMovements).values({ operationId: operation.id, kind: "transfer", equipmentId: instance.id });
      }

      const remaining = listing.quantityRemaining - quantity;
      await tx.update(marketListings).set(remaining === 0n
        ? { quantityRemaining: 0n, status: "sold", closedAt: new Date(nowMs) }
        : { quantityRemaining: remaining }).where(eq(marketListings.id, listing.id));
      await tx.insert(marketTrades).values({
        id: tradeId, listingId: listing.id, buyerAccountId: buyerId, sellerAccountId: sellerId, quantity,
        unitPriceGold: listing.unitPriceGold, totalGold: quote.totalGold, feeGold: quote.feeGold, netGold: quote.netGold,
        buyerOperationId: operation.id, sellerOperationId: sale.id, createdAt: new Date(nowMs),
      });
      return this.readPurchase(tx, operation.id);
    });
  }

  /** Anúncios da conta: abertos (inclusive os vencidos a recolher) primeiro, do mais novo ao mais antigo, em páginas por cursor. */
  mine(accountId: string, query: { limit?: number | undefined; cursor?: string | undefined }): Promise<MarketMineList> {
    const limit = query.limit ?? marketMineLimit;
    const cursor = query.cursor === undefined ? undefined : decodeCursor(query.cursor);
    return this.database.db.transaction(async (tx) => {
      const afterCursor = cursor === undefined ? undefined : sql`(${closedFlag} > ${cursor.closed}::boolean
        or (${closedFlag} = ${cursor.closed}::boolean and (${marketListings.createdAt} < ${new Date(cursor.createdAtMs).toISOString()}::timestamptz
          or (${marketListings.createdAt} = ${new Date(cursor.createdAtMs).toISOString()}::timestamptz and ${marketListings.id} < ${cursor.id}::uuid))))`;
      const rows = await listingViews(tx).where(and(eq(marketListings.sellerAccountId, accountId), afterCursor))
        .orderBy(closedFlag, desc(marketListings.createdAt), desc(marketListings.id)).limit(limit + 1);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      const nextCursor = rows.length > limit && last !== undefined
        ? encodeCursor({ closed: last.row.status !== "active", createdAtMs: last.row.createdAt.getTime(), id: last.row.id })
        : null;
      return { listings: describeListings(page, this.now()), nextCursor, limit };
    }, readOnly);
  }

  /**
   * Busca de anúncios compráveis (status `active` e prazo não vencido pelo relógio do servidor), do menor preço unitário ao maior,
   * com keyset em `(unit_price_gold, id)`. O ID é UUID v7, então o desempate segue a ordem de criação e a mesma ordem sai direto
   * dos índices parciais `market_listings_browse_*`. Os predicados `kind` e `status` entram como literais para casá-los. Filtros
   * de catálogo (slot, classe, nível) viram um conjunto de IDs de definição; conjunto vazio devolve página vazia. Os anúncios da
   * própria conta aparecem com `own`.
   */
  browse(accountId: string, query: MarketBrowseQuery): Promise<MarketBrowseList> {
    const limit = query.limit ?? marketBrowseDefaultLimit;
    const cursor = query.cursor === undefined ? undefined : decodeBrowseCursor(query.cursor);
    const empty = { listings: [], nextCursor: null, limit };
    const catalogIds = matchingDefinitionIds(query);
    const definitionIds = query.definitionId === undefined ? catalogIds : (catalogIds?.includes(query.definitionId) ?? true) ? [query.definitionId] : [];
    if (definitionIds?.length === 0) return Promise.resolve(empty);

    const nowMs = this.now();
    const conditions: (SQL | undefined)[] = [
      sql`${marketListings.status} = 'active'`, sql`${marketListings.expiresAt} > ${new Date(nowMs).toISOString()}::timestamptz`,
    ];
    const equipmentOnly = query.kind === "equipment" || definitionIds !== undefined || query.rarity !== undefined
      || query.minEnhancement !== undefined || query.maxEnhancement !== undefined;
    if (query.itemId !== undefined) {
      conditions.push(sql`${marketListings.kind} = 'stack'`, eq(marketListings.itemId, query.itemId));
    } else if (query.kind === "stack") {
      conditions.push(sql`${marketListings.kind} = 'stack'`);
    }
    if (equipmentOnly) conditions.push(sql`${marketListings.kind} = 'equipment'`);
    if (definitionIds !== undefined) conditions.push(inArray(marketListings.equipmentDefinitionId, definitionIds));
    if (query.rarity !== undefined) conditions.push(eq(marketListings.equipmentRarity, query.rarity));
    if (query.minEnhancement !== undefined) conditions.push(sql`${marketListings.equipmentEnhancementLevel} >= ${query.minEnhancement}`);
    if (query.maxEnhancement !== undefined) conditions.push(sql`${marketListings.equipmentEnhancementLevel} <= ${query.maxEnhancement}`);
    if (cursor !== undefined) {
      conditions.push(sql`(${marketListings.unitPriceGold}, ${marketListings.id}) > (${cursor.unitPriceGold}::bigint, ${cursor.id}::uuid)`);
    }

    return this.database.db.transaction(async (tx) => {
      const rows = await listingViews(tx).where(and(...conditions))
        .orderBy(marketListings.unitPriceGold, marketListings.id).limit(limit + 1);
      const page = rows.slice(0, limit);
      const last = page.at(-1);
      const nextCursor = rows.length > limit && last !== undefined
        ? encodeBrowseCursor({ unitPriceGold: last.row.unitPriceGold.toString(), id: last.row.id }) : null;
      const described = describeListings(page, nowMs);
      return {
        listings: described.map((listing, index) => ({ ...listing, own: page[index]?.row.sellerAccountId === accountId })),
        nextCursor, limit,
      };
    }, readOnly);
  }

  /**
   * Histórico de compras e vendas da conta, nos dois papéis, do mais novo ao mais antigo, com keyset em `(created_at, id)`.
   * Cada papel lê pelo seu índice (`market_trades_buyer_idx` e `market_trades_seller_idx`) e as duas listas são fundidas;
   * comprador e vendedor são sempre contas distintas, então nenhuma compra se repete. O item sai do anúncio, que guarda o
   * retrato congelado do equipamento (definição, raridade e nível), sem depender da instância viva.
   */
  trades(accountId: string, query: MarketTradesQuery): Promise<MarketTradesList> {
    const limit = query.limit ?? marketBrowseDefaultLimit;
    const cursor = query.cursor === undefined ? undefined : decodeTradeCursor(query.cursor);
    const roles = query.role === undefined ? (["buyer", "seller"] as const) : ([query.role] as const);
    return this.database.db.transaction(async (tx) => {
      const entries: (MarketTradeEntry & { createdAtMs: number })[] = [];
      for (const role of roles) {
        const own = role === "buyer" ? marketTrades.buyerAccountId : marketTrades.sellerAccountId;
        const other = role === "buyer" ? marketTrades.sellerAccountId : marketTrades.buyerAccountId;
        const after = cursor === undefined ? undefined
          : sql`(${marketTrades.createdAt}, ${marketTrades.id}) < (${new Date(cursor.createdAtMs).toISOString()}::timestamptz, ${cursor.id}::uuid)`;
        const rows = await tx.select({
          trade: marketTrades, username: accounts.username, kind: marketListings.kind, itemId: marketListings.itemId,
          definitionId: marketListings.equipmentDefinitionId, rarity: marketListings.equipmentRarity,
          enhancementLevel: marketListings.equipmentEnhancementLevel,
        }).from(marketTrades)
          .innerJoin(marketListings, eq(marketListings.id, marketTrades.listingId))
          .innerJoin(accounts, eq(accounts.id, other))
          .where(and(eq(own, accountId), after))
          .orderBy(desc(marketTrades.createdAt), desc(marketTrades.id)).limit(limit + 1);
        for (const { trade, username, kind, itemId, definitionId, rarity, enhancementLevel } of rows) {
          entries.push({
            id: trade.id, listingId: trade.listingId, quantity: trade.quantity.toString(), unitPriceGold: trade.unitPriceGold.toString(),
            totalGold: trade.totalGold.toString(), feeGold: trade.feeGold.toString(), netGold: trade.netGold.toString(),
            createdAt: trade.createdAt.toISOString(), createdAtMs: trade.createdAt.getTime(), role, counterparty: { username }, kind, itemId,
            equipment: definitionId === null || rarity === null || enhancementLevel === null
              ? null : { definitionId, rarity, enhancementLevel },
          });
        }
      }
      entries.sort((a, b) => b.createdAtMs - a.createdAtMs || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
      const page = entries.slice(0, limit);
      const last = page.at(-1);
      const nextCursor = entries.length > limit && last !== undefined ? encodeTradeCursor({ createdAtMs: last.createdAtMs, id: last.id }) : null;
      return { trades: page.map(({ createdAtMs: _createdAtMs, ...entry }) => entry), nextCursor, limit };
    }, readOnly);
  }

  /** Resposta da compra reconstruída do ledger pela operação do comprador: a compra, o saldo depois dela e o anúncio de agora. */
  private async readPurchase(tx: DatabaseTransaction, buyerOperationId: string): Promise<MarketPurchaseResult> {
    const [trade] = await tx.select().from(marketTrades).where(eq(marketTrades.buyerOperationId, buyerOperationId));
    const [debit] = await tx.select({ balanceAfter: walletTransactions.balanceAfter }).from(walletTransactions)
      .where(eq(walletTransactions.operationId, buyerOperationId));
    if (trade === undefined || debit === undefined) throw new Error("Compra ausente para a operação registrada.");
    return {
      trade: {
        id: trade.id, listingId: trade.listingId, quantity: trade.quantity.toString(), unitPriceGold: trade.unitPriceGold.toString(),
        totalGold: trade.totalGold.toString(), feeGold: trade.feeGold.toString(), netGold: trade.netGold.toString(),
        createdAt: trade.createdAt.toISOString(),
      },
      listing: await this.readOne(tx, marketListings.id, trade.listingId),
      gold: debit.balanceAfter.toString(),
    };
  }

  /** Anúncio já gravado, por chave, para a resposta de uma execução nova ou da repetição idempotente. */
  private async readOne(
    tx: DatabaseTransaction, column: typeof marketListings.id | typeof marketListings.openOperationId | typeof marketListings.closeOperationId,
    value: string,
  ): Promise<MarketListing> {
    const [view] = await listingViews(tx).where(eq(column, value));
    if (view === undefined) throw new Error("Anúncio ausente para a operação registrada.");
    const [listing] = describeListings([view], this.now());
    if (listing === undefined) throw new Error("Falha ao descrever o anúncio.");
    return listing;
  }
}
