import { randomUUID } from "node:crypto";
import { marketListing, marketMineList, marketPurchaseResult, marketTradesList } from "@medieval-rpg/contracts";
import { marketRules } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createApp } from "../src/app.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000, max: 20 });
const epoch = Date.UTC(2026, 11, 3);
const dayMs = 24 * 3_600_000;
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

const ascending = (a: bigint, b: bigint) => (a < b ? -1 : a > b ? 1 : 0);

const ore = "copper-ore";
const pelt = "wolf-pelt";

type Amount = string | bigint | number;
const stackBody = (itemId: string, quantity: Amount, unitPriceGold: Amount = "7", durationMs: number = dayMs) =>
  ({ kind: "stack", itemId, quantity: quantity.toString(), unitPriceGold: unitPriceGold.toString(), durationMs });
const equipmentBody = (equipmentId: string, unitPriceGold: Amount = "50", durationMs: number = 3 * dayMs) =>
  ({ kind: "equipment", equipmentId, unitPriceGold: unitPriceGold.toString(), durationMs });

const list = (owner: Owner, body: object) => f.post(owner, "/market/listings", body);
const cancel = (owner: Owner, id: string) => f.post(owner, `/market/listings/${id}/cancel`, {});
const buy = (owner: Owner, id: string, quantity: Amount, price: Amount, key: string | null = randomUUID()) =>
  f.post(owner, `/market/listings/${id}/purchase`, { quantity: quantity.toString(), expectedUnitPriceGold: price.toString() }, key);

async function created(owner: Owner, body: object) {
  const response = await list(owner, body);
  expect(response.statusCode, response.body).toBe(201);
  return marketListing.parse(response.json());
}

async function bought(owner: Owner, id: string, quantity: Amount, price: Amount, key?: string | null) {
  const response = await buy(owner, id, quantity, price, key);
  expect(response.statusCode, response.body).toBe(200);
  return marketPurchaseResult.parse(response.json());
}

async function operationCount(accountId: string, kind: string) {
  const { rows } = await pool.query<{ total: number }>(
    "select count(*)::int as total from game.economy_operations where account_id = $1 and kind = $2", [accountId, kind]);
  return rows[0]?.total ?? 0;
}

async function listingRow(id: string) {
  const { rows } = await pool.query<{ status: string; remaining: string; returned: string; closed: boolean }>(
    "select status, quantity_remaining::text as remaining, quantity_returned::text as returned, closed_at is not null as closed from game.market_listings where id = $1", [id]);
  return rows[0];
}

async function tradeCount(listingId: string) {
  const { rows } = await pool.query<{ total: number }>("select count(*)::int as total from game.market_trades where listing_id = $1", [listingId]);
  return rows[0]?.total ?? 0;
}

async function holder(equipmentId: string) {
  const { rows } = await pool.query<{ account_id: string | null; custody_listing_id: string | null }>(
    "select account_id, custody_listing_id from game.equipment_instances where id = $1", [equipmentId]);
  return rows[0];
}

async function boots(owner: Owner, count = 1) {
  await f.grant(owner.id, { equipmentGrants: Array.from({ length: count }, () => "training-boots") });
  const ids = await f.freeIds(owner, "training-boots");
  expect(ids.length).toBeGreaterThanOrEqual(count);
  return ids;
}

async function reconcile(...owners: Owner[]) {
  for (const owner of owners) await f.expectLedgerMatchesBalances(owner.id);
  await f.expectMarketGoldConserved();
}

/** Estado econômico observável de uma conta, para provar que uma recusa não teve efeito. */
async function snapshot(owner: Owner, listingId: string) {
  return { gold: await f.goldOf(owner), ore: await f.stackOf(owner, ore), listing: await listingRow(listingId), trades: await tradeCount(listingId),
    buys: await operationCount(owner.id, "market-buy") };
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [], now: () => now });
  await app.init();
}, 10_000);

beforeEach(() => {
  now = epoch;
});

afterAll(async () => {
  try {
    await f.closeMarketListings();
    await app?.close();
  } finally {
    await pool.end();
  }
});

test("compra total de uma pilha: bens, ouro, taxa, anúncio vendido e ledger conferem", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(seller.id, { gold: 5n, stacks: [{ itemId: ore, quantity: 100n }] });
  await f.grant(buyer.id, { gold: 100n });
  const listing = await created(seller, stackBody(ore, 10, 7));
  expect(listing.fullSale).toEqual({ totalGold: "70", feeGold: "4", netGold: "66" });

  now = epoch + 1_000;
  const result = await bought(buyer, listing.id, 10, 7);
  expect(result.trade).toMatchObject({
    listingId: listing.id, quantity: "10", unitPriceGold: "7", totalGold: "70", feeGold: "4", netGold: "66", createdAt: new Date(now).toISOString(),
  });
  expect(result.gold).toBe("30");
  expect(result.listing).toMatchObject({
    id: listing.id, status: "sold", quantityRemaining: "0", quantityReturned: "0", quantitySold: "10", expired: false,
    closedAt: new Date(now).toISOString(), feeBps: marketRules.feeBps, rulesVersion: marketRules.version,
  });
  expect(await f.goldOf(buyer)).toBe(30n);
  expect(await f.stackOf(buyer, ore)).toBe(10n);
  expect(await f.goldOf(seller)).toBe(71n); // 5 + 66; a taxa de 4 sai da economia
  expect(await f.stackOf(seller, ore)).toBe(90n);
  expect(await operationCount(buyer.id, "market-buy")).toBe(1);
  expect(await operationCount(seller.id, "market-sale")).toBe(1);
  const fee = await pool.query("select fee_gold::text, buyer_account_id, seller_account_id from game.market_trades where id = $1", [result.trade.id]);
  expect(fee.rows).toEqual([{ fee_gold: "4", buyer_account_id: buyer.id, seller_account_id: seller.id }]);

  // Encerrado: não se compra de novo nem se cancela.
  const again = await buy(buyer, listing.id, 1, 7);
  expect(again.statusCode).toBe(409);
  expect(JSON.stringify(again.json())).toContain("encerrado");
  expect((await cancel(seller, listing.id)).statusCode).toBe(409);
  await reconcile(seller, buyer);
}, 30_000);

test("compra de equipamento: a instância muda de dono, aparece no inventário do comprador e pode ser equipada", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  const mage = await f.newCharacter(buyer, "mage");
  await f.setLevel(mage, 2);
  const [bootsId] = await boots(seller);
  if (bootsId === undefined) throw new Error("Botas ausentes.");
  await f.grant(buyer.id, { gold: 60n });
  const listing = await created(seller, equipmentBody(bootsId, 50));
  expect(listing.fullSale).toEqual({ totalGold: "50", feeGold: "3", netGold: "47" });

  const result = await bought(buyer, listing.id, 1, 50);
  expect(result.trade).toMatchObject({ quantity: "1", totalGold: "50", feeGold: "3", netGold: "47" });
  expect(result.listing).toMatchObject({ status: "sold", quantityRemaining: "0", quantitySold: "1" });
  expect(result.gold).toBe("10");
  expect(await holder(bootsId)).toEqual({ account_id: buyer.id, custody_listing_id: null });
  expect(await f.freeIds(buyer, "training-boots")).toEqual([bootsId]);
  expect(await f.freeIds(seller, "training-boots")).toEqual([]);
  expect(await f.goldOf(seller)).toBe(47n);
  const moves = await pool.query("select m.kind from game.inventory_movements m where m.equipment_id = $1 order by m.id", [bootsId]);
  expect(moves.rows.map(({ kind }) => kind)).toEqual(["grant", "escrow", "transfer"]);

  expect((await f.equip(buyer, mage, "feet", bootsId)).statusCode).toBe(204);
  expect((await f.equip(seller, await f.newCharacter(seller), "feet", bootsId)).statusCode).toBe(404);
  expect((await f.unequip(buyer, mage, "feet")).statusCode).toBe(204);

  // O comprador pode anunciar de novo o item recebido, e o ledger dele continua fechando.
  const relisted = await created(buyer, equipmentBody(bootsId, 80));
  expect(relisted.id).not.toBe(listing.id);
  expect(await holder(bootsId)).toEqual({ account_id: null, custody_listing_id: relisted.id });
  await reconcile(seller, buyer);
}, 30_000);

test("equipamento comprado e depois reciclado ou vendido ao NPC pelo comprador: nada quebra e o histórico do vendedor permanece", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(buyer.id, { gold: 500n });
  await f.grant(seller.id, { equipmentGrants: [{ definitionId: "training-boots", rarity: "rare" }, { definitionId: "iron-cap", rarity: "epic" }] });
  const [bootsId] = await f.freeIds(seller, "training-boots");
  const [capId] = await f.freeIds(seller, "iron-cap");
  if (bootsId === undefined || capId === undefined) throw new Error("Equipamentos ausentes.");
  const bootsListing = await created(seller, equipmentBody(bootsId, 40));
  const capListing = await created(seller, equipmentBody(capId, 60));
  const bootsKey = randomUUID();
  const capKey = randomUUID();
  const bootsPurchase = await bought(buyer, bootsListing.id, 1, 40, bootsKey);
  const capPurchase = await bought(buyer, capListing.id, 1, 60, capKey);

  const recycled = await f.recycle(buyer, bootsId);
  expect(recycled.statusCode, recycled.body).toBeLessThan(300);
  const sold = await f.sellToNpc(buyer, capId);
  expect(sold.statusCode, sold.body).toBeLessThan(300);
  expect(await holder(bootsId)).toBeUndefined();
  expect(await holder(capId)).toBeUndefined();

  // O vendedor ainda lê os dois anúncios vendidos, com o retrato congelado, mesmo sem as instâncias.
  const response = await f.get(seller, "/market/listings/mine");
  expect(response.statusCode, response.body).toBe(200);
  const { listings } = marketMineList.parse(response.json());
  expect(new Map(listings.map((entry) => [entry.id, entry]))).toEqual(new Map([
    [bootsListing.id, expect.objectContaining({ status: "sold", equipment: expect.objectContaining({ id: bootsId, available: true, definitionId: "training-boots", rarity: "rare", enhancementLevel: 0 }) })],
    [capListing.id, expect.objectContaining({ status: "sold", equipment: expect.objectContaining({ id: capId, available: true, definitionId: "iron-cap", rarity: "epic", enhancementLevel: 0 }) })],
  ]));

  // A repetição idempotente devolve a compra original, e o anúncio do resultado também sai do retrato.
  for (const [listing, key, original] of [[bootsListing, bootsKey, bootsPurchase], [capListing, capKey, capPurchase]] as const) {
    const replay = await buy(buyer, listing.id, 1, listing.unitPriceGold, key);
    expect(replay.statusCode, replay.body).toBe(200);
    expect(marketPurchaseResult.parse(replay.json())).toEqual(original);
  }

  // O histórico dos dois papéis mostra raridade e aprimoramento congelados.
  for (const owner of [seller, buyer]) {
    const history = await f.get(owner, "/market/trades");
    expect(history.statusCode, history.body).toBe(200);
    expect(marketTradesList.parse(history.json()).trades.map(({ listingId, equipment }) => [listingId, equipment])).toEqual([
      [capListing.id, { definitionId: "iron-cap", rarity: "epic", enhancementLevel: 0 }],
      [bootsListing.id, { definitionId: "training-boots", rarity: "rare", enhancementLevel: 0 }],
    ]);
  }
  for (const owner of [seller, buyer]) {
    await f.expectCustodyConsistent(owner.id);
    await f.expectMarketTradesConsistent(owner.id);
    await f.expectEquipmentHistoryConsistent(owner.id);
  }
  await reconcile(seller, buyer);
}, 30_000);

test("o vendedor não vê o aprimoramento que o comprador faz depois da compra: o anúncio fica no retrato congelado", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(buyer.id, { gold: 100n });
  const [bootsId] = await boots(seller);
  if (bootsId === undefined) throw new Error("Botas ausentes.");
  const listing = await created(seller, equipmentBody(bootsId, 30));
  await bought(buyer, listing.id, 1, 30);

  await f.seedEnhancement(bootsId, 1, 1n);
  const { rows } = await pool.query<{ enhancement_level: number }>("select enhancement_level from game.equipment_instances where id = $1", [bootsId]);
  expect(rows[0]?.enhancement_level).toBe(1);

  const seen = marketMineList.parse((await f.get(seller, "/market/listings/mine")).json());
  expect(seen.listings.map(({ id, equipment }) => [id, equipment?.enhancementLevel, equipment?.enhancementRulesVersion])).toEqual([[listing.id, 0, null]]);
  const trade = marketTradesList.parse((await f.get(seller, "/market/trades")).json());
  expect(trade.trades.map(({ equipment }) => equipment?.enhancementLevel)).toEqual([0]);
  await f.expectCustodyConsistent(seller.id);
  await reconcile(seller, buyer);
}, 30_000);

test("compras parciais somam a taxa do anúncio inteiro, qualquer que seja a divisão", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(buyer.id, { gold: 10_000n });
  const splits: readonly (readonly number[])[] = [[10], [3, 3, 4], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1], [9, 1], [2, 5, 3]];
  for (const split of splits) {
    await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 10n }] });
    const listing = await created(seller, stackBody(ore, 10, 7));
    let paid = 0n;
    let fees = 0n;
    let received = 0n;
    let soldSoFar = 0;
    for (const quantity of split) {
      const result = await bought(buyer, listing.id, quantity, 7);
      soldSoFar += quantity;
      paid += BigInt(result.trade.totalGold);
      fees += BigInt(result.trade.feeGold);
      received += BigInt(result.trade.netGold);
      expect(result.listing).toMatchObject({
        quantityRemaining: (10 - soldSoFar).toString(), quantitySold: soldSoFar.toString(), status: soldSoFar === 10 ? "sold" : "active",
      });
    }
    // 10 × 7 = 70 a 5%: 3,5 arredondado para cima = 4, igual à venda inteira.
    expect([paid, fees, received]).toEqual([70n, 4n, 66n]);
    expect(await tradeCount(listing.id)).toBe(split.length);
    expect((await listingRow(listing.id))?.closed).toBe(true);
  }
  expect(await f.stackOf(buyer, ore)).toBe(50n);
  await reconcile(seller, buyer);
}, 60_000);

test("preço 1 e quantidade 1: o líquido é zero, o vendedor não recebe ouro e a operação e a compra ficam registradas", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(seller.id, { gold: 9n, stacks: [{ itemId: pelt, quantity: 3n }] });
  await f.grant(buyer.id, { gold: 4n });
  const listing = await created(seller, stackBody(pelt, 3, 1));
  expect(listing.fullSale).toEqual({ totalGold: "3", feeGold: "1", netGold: "2" });

  // Uma unidade a 1 de ouro: a taxa de 5% arredonda para 1 e consome tudo.
  const first = await bought(buyer, listing.id, 1, 1);
  expect(first.trade).toMatchObject({ totalGold: "1", feeGold: "1", netGold: "0" });
  expect(first.gold).toBe("3");
  expect(await f.goldOf(seller)).toBe(9n);
  const sale = await pool.query<{ id: string; wallet: number }>(
    `select o.id, (select count(*) from game.wallet_transactions w where w.operation_id = o.id)::int as wallet
     from game.economy_operations o join game.market_trades t on t.seller_operation_id = o.id where t.id = $1 and o.kind = 'market-sale'`, [first.trade.id]);
  expect(sale.rows).toHaveLength(1);
  expect(sale.rows[0]?.wallet).toBe(0);

  // As duas restantes: acumulado 3 → ceil(0,15) = 1 no total, então a taxa das próximas é 0 e o vendedor recebe tudo.
  const second = await bought(buyer, listing.id, 2, 1);
  expect(second.trade).toMatchObject({ totalGold: "2", feeGold: "0", netGold: "2" });
  expect(await f.goldOf(seller)).toBe(11n);
  expect(await f.stackOf(buyer, pelt)).toBe(3n);
  expect(await f.goldOf(buyer)).toBe(1n);
  expect(await operationCount(seller.id, "market-sale")).toBe(2);
  await reconcile(seller, buyer);
}, 30_000);

test("recusas sem efeito: o próprio anúncio, inexistente, expirado, encerrado, ouro insuficiente, preço diferente e acima do restante", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  const poor = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 100n }, { itemId: pelt, quantity: 10n }] });
  await f.grant(buyer.id, { gold: 500n });
  await f.grant(poor.id, { gold: 20n });
  const listing = await created(seller, stackBody(ore, 10, 7));
  const before = await snapshot(buyer, listing.id);

  const own = await buy(seller, listing.id, 1, 7);
  expect(own.statusCode).toBe(409);
  expect(JSON.stringify(own.json())).toContain("próprio anúncio");
  expect(await operationCount(seller.id, "market-buy")).toBe(0);
  expect((await buy(buyer, await f.newId(), 1, 7)).statusCode).toBe(404);

  const wrongPrice = await buy(buyer, listing.id, 1, 6);
  expect(wrongPrice.statusCode).toBe(409);
  expect(JSON.stringify(wrongPrice.json())).toContain("preço mudou");
  expect((await buy(buyer, listing.id, 11, 7)).statusCode).toBe(409);
  expect(JSON.stringify((await buy(poor, listing.id, 3, 7)).json())).toContain("Ouro insuficiente");
  expect(await f.goldOf(poor)).toBe(20n);
  expect(await f.stackOf(poor, ore)).toBe(0n);
  expect(await snapshot(buyer, listing.id)).toEqual(before);
  expect(await f.goldOf(seller)).toBe(0n);

  // O prazo é exclusivo: um instante antes ainda vale; no instante exato, expirou, sem efeito e sem recolher o anúncio.
  const expiring = await created(seller, stackBody(pelt, 4, 3, dayMs));
  now = epoch + dayMs - 1;
  expect((await buy(buyer, expiring.id, 1, 3)).statusCode).toBe(200);
  now = epoch + dayMs;
  const expired = await buy(buyer, expiring.id, 1, 3);
  expect(expired.statusCode).toBe(409);
  expect(JSON.stringify(expired.json())).toContain("expirado");
  expect(await listingRow(expiring.id)).toMatchObject({ status: "active", remaining: "3", closed: false });
  expect(await tradeCount(expiring.id)).toBe(1);
  expect(await f.stackOf(buyer, pelt)).toBe(1n);

  // Cancelado no prazo (`cancelled`) e recolhido depois dele (`reclaimed`): ambos encerrados, nenhum se compra.
  expect(marketListing.parse((await cancel(seller, expiring.id)).json()).status).toBe("reclaimed");
  now = epoch;
  const live = await created(seller, stackBody(pelt, 2, 3));
  expect(marketListing.parse((await cancel(seller, live.id)).json()).status).toBe("cancelled");
  now = epoch + 2 * dayMs;
  expect(marketListing.parse((await cancel(seller, listing.id)).json()).status).toBe("reclaimed");
  now = epoch;
  for (const [id, price] of [[expiring.id, 3], [live.id, 3], [listing.id, 7]] as const) {
    const closed = await buy(buyer, id, 1, price);
    expect(closed.statusCode).toBe(409);
    expect(JSON.stringify(closed.json())).toContain("encerrado");
  }
  expect(await f.stackOf(buyer, ore)).toBe(0n);
  await reconcile(seller, buyer, poor);
}, 40_000);

test("contrato da rota: chave obrigatória, corpo estrito, equipamento só em uma unidade e sessão exigida", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 10n }] });
  await f.grant(buyer.id, { gold: 1_000n });
  const [bootsId] = await boots(seller);
  if (bootsId === undefined) throw new Error("Botas ausentes.");
  const stack = await created(seller, stackBody(ore, 10, 7));
  const gear = await created(seller, equipmentBody(bootsId, 40));
  const path = (id: string) => `/market/listings/${id}/purchase`;

  expect((await buy(buyer, stack.id, 1, 7, null)).statusCode).toBe(400);
  expect((await buy(buyer, stack.id, 1, 7, "nao-e-uuid")).statusCode).toBe(400);
  expect((await f.post(buyer, "/market/listings/nao-e-uuid/purchase", { quantity: "1", expectedUnitPriceGold: "7" })).statusCode).toBe(400);
  const invalid = [
    {}, { quantity: "1" }, { expectedUnitPriceGold: "7" }, { quantity: "0", expectedUnitPriceGold: "7" }, { quantity: "01", expectedUnitPriceGold: "7" },
    { quantity: "-1", expectedUnitPriceGold: "7" }, { quantity: "1.5", expectedUnitPriceGold: "7" }, { quantity: 1, expectedUnitPriceGold: "7" },
    { quantity: "1", expectedUnitPriceGold: "0" }, { quantity: "1", expectedUnitPriceGold: "07" }, { quantity: "1", expectedUnitPriceGold: 7 },
    { quantity: "9223372036854775808", expectedUnitPriceGold: "7" }, { quantity: "1", expectedUnitPriceGold: "9223372036854775808" },
    { quantity: "1", expectedUnitPriceGold: "7", extra: true },
  ];
  for (const body of invalid) {
    const response = await f.post(buyer, path(stack.id), body);
    expect([response.statusCode, JSON.stringify(body)]).toEqual([400, JSON.stringify(body)]);
  }
  expect((await f.api().inject({ method: "POST", url: path(stack.id), payload: { quantity: "1", expectedUnitPriceGold: "7" }, headers: { "idempotency-key": randomUUID() } })).statusCode).toBe(401);

  // Equipamento é uma unidade: outra quantidade é 400, mesmo a acima do restante, e nada acontece.
  for (const quantity of ["2", "3", "9223372036854775807"]) {
    expect((await buy(buyer, gear.id, quantity, 40)).statusCode).toBe(400);
  }
  expect(await holder(bootsId)).toEqual({ account_id: null, custody_listing_id: gear.id });
  expect(await operationCount(buyer.id, "market-buy")).toBe(0);
  expect(await f.goldOf(buyer)).toBe(1_000n);
  await reconcile(seller, buyer);
}, 30_000);

test("replay idempotente devolve a mesma resposta sem novo efeito; a chave com outro corpo responde 409", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 20n }] });
  await f.grant(buyer.id, { gold: 200n });
  const listing = await created(seller, stackBody(ore, 20, 7));
  const key = randomUUID();

  const first = await buy(buyer, listing.id, 6, 7, key);
  const second = await buy(buyer, listing.id, 6, 7, key);
  expect(first.statusCode).toBe(200);
  expect(second.statusCode).toBe(200);
  expect(second.json()).toEqual(first.json());
  expect(await f.stackOf(buyer, ore)).toBe(6n);
  expect(await f.goldOf(buyer)).toBe(200n - 42n);
  expect(await operationCount(buyer.id, "market-buy")).toBe(1);
  expect(await operationCount(seller.id, "market-sale")).toBe(1);
  expect(await tradeCount(listing.id)).toBe(1);

  for (const [quantity, price] of [[7, 7], [6, 8], [5, 7]] as const) {
    expect((await buy(buyer, listing.id, quantity, price, key)).statusCode).toBe(409);
  }
  expect((await buy(buyer, await f.newId(), 6, 7, key)).statusCode).toBe(404);
  expect(await f.stackOf(buyer, ore)).toBe(6n);

  // Depois de outra compra, a repetição ainda devolve a mesma compra e o mesmo saldo, sem efeito.
  await bought(buyer, listing.id, 4, 7);
  const replay = marketPurchaseResult.parse((await buy(buyer, listing.id, 6, 7, key)).json());
  expect(replay.trade).toEqual(marketPurchaseResult.parse(first.json()).trade);
  expect(replay.gold).toBe(marketPurchaseResult.parse(first.json()).gold);
  expect(replay.listing.quantitySold).toBe("10");
  expect(await f.stackOf(buyer, ore)).toBe(10n);

  // A mesma chave em paralelo tem um só efeito.
  const parallelKey = randomUUID();
  const race = await Promise.all([buy(buyer, listing.id, 2, 7, parallelKey), buy(buyer, listing.id, 2, 7, parallelKey)]);
  expect(race.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(race[0]?.json()).toEqual(race[1]?.json());
  expect(await f.stackOf(buyer, ore)).toBe(12n);
  expect(await tradeCount(listing.id)).toBe(3);
  await reconcile(seller, buyer);
}, 30_000);

test("a compra usa a taxa e a versão de regras gravadas no anúncio; versão desconhecida recusa sem efeito", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 40n }, { itemId: pelt, quantity: 10n }] });
  await f.grant(buyer.id, { gold: 1_000n });
  const frozen = await created(seller, stackBody(ore, 10, 10));
  const unknown = await created(seller, stackBody(pelt, 10, 10));
  await pool.query("update game.market_listings set fee_bps = 1000 where id = $1", [frozen.id]);
  await pool.query("update game.market_listings set rules_version = 'market-9.9.9' where id = $1", [unknown.id]);

  const result = await bought(buyer, frozen.id, 4, 10);
  expect(result.trade).toMatchObject({ totalGold: "40", feeGold: "4", netGold: "36" }); // 10%, não os 5% vigentes
  const refused = await buy(buyer, unknown.id, 1, 10);
  expect(refused.statusCode).toBe(409);
  expect(await listingRow(unknown.id)).toMatchObject({ status: "active", remaining: "10" });
  expect(await f.stackOf(buyer, pelt)).toBe(0n);
  expect(await f.goldOf(buyer)).toBe(960n);
  await reconcile(seller, buyer);
}, 30_000);

test("dois compradores disputam a última unidade: exatamente um vence e o estoque nunca fica negativo", async () => {
  const seller = await f.newAccount();
  const rivals = [await f.newAccount(), await f.newAccount(), await f.newAccount()];
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 10n }] });
  for (const rival of rivals) await f.grant(rival.id, { gold: 100n });
  const listing = await created(seller, stackBody(ore, 1, 9));

  const results = await Promise.all(rivals.map((rival) => buy(rival, listing.id, 1, 9)));
  expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409, 409]);
  expect(await listingRow(listing.id)).toMatchObject({ status: "sold", remaining: "0" });
  expect(await tradeCount(listing.id)).toBe(1);
  const stocks = await Promise.all(rivals.map((rival) => f.stackOf(rival, ore)));
  expect(stocks.toSorted(ascending)).toEqual([0n, 0n, 1n]);
  const golds = await Promise.all(rivals.map((rival) => f.goldOf(rival)));
  expect(golds.toSorted(ascending)).toEqual([91n, 100n, 100n]);

  // O mesmo vale para um equipamento.
  const [bootsId] = await boots(seller);
  if (bootsId === undefined) throw new Error("Botas ausentes.");
  const gear = await created(seller, equipmentBody(bootsId, 20));
  const gearRace = await Promise.all(rivals.map((rival) => buy(rival, gear.id, 1, 20)));
  expect(gearRace.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409, 409]);
  const winner = rivals[gearRace.findIndex(({ statusCode }) => statusCode === 200)];
  expect(await holder(bootsId)).toEqual({ account_id: winner?.id, custody_listing_id: null });
  await reconcile(seller, ...rivals);
}, 40_000);

test("compra contra cancelamento: o resultado é consistente, com a custódia indo ao comprador ou voltando ao vendedor", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(buyer.id, { gold: 1_000n });
  for (let round = 0; round < 6; round += 1) {
    await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 10n }] });
    const [bootsId] = await boots(seller);
    if (bootsId === undefined) throw new Error("Botas ausentes.");
    const stack = await created(seller, stackBody(ore, 10, 5));
    const gear = await created(seller, equipmentBody(bootsId, 30));
    const [stackBuy, stackCancel, gearBuy, gearCancel] = await Promise.all([
      buy(buyer, stack.id, 4, 5), cancel(seller, stack.id), buy(buyer, gear.id, 1, 30), cancel(seller, gear.id),
    ]);
    expect([stackBuy, stackCancel, gearBuy, gearCancel].map(({ statusCode }) => statusCode).every((code) => code === 200 || code === 409)).toBe(true);

    const stackFinal = await listingRow(stack.id);
    if (stackBuy.statusCode === 200) {
      // Comprou antes de cancelar (o cancelamento devolve só o restante de 6) ou o cancelamento perdeu para a compra.
      expect(await tradeCount(stack.id)).toBe(1);
      expect(stackFinal).toMatchObject(stackCancel.statusCode === 200 ? { status: "cancelled", returned: "6" } : { status: "active", remaining: "6" });
    } else {
      expect(stackCancel.statusCode).toBe(200);
      expect(stackFinal).toMatchObject({ status: "cancelled", returned: "10" });
      expect(await tradeCount(stack.id)).toBe(0);
    }
    const gearFinal = await listingRow(gear.id);
    if (gearBuy.statusCode === 200) {
      expect(gearCancel.statusCode).toBe(409);
      expect(gearFinal?.status).toBe("sold");
      expect(await holder(bootsId)).toEqual({ account_id: buyer.id, custody_listing_id: null });
    } else {
      expect(gearCancel.statusCode).toBe(200);
      expect(gearFinal?.status).toBe("cancelled");
      expect(await holder(bootsId)).toEqual({ account_id: seller.id, custody_listing_id: null });
    }
    // Encerra o que sobrou para a próxima rodada anunciar de novo a pilha.
    if (stackFinal?.status === "active") expect((await cancel(seller, stack.id)).statusCode).toBe(200);
    await reconcile(seller, buyer);
  }
}, 60_000);

test("duas contas comprando uma da outra ao mesmo tempo terminam sem deadlock", async () => {
  const first = await f.newAccount();
  const second = await f.newAccount();
  await f.grant(first.id, { gold: 1_000n, stacks: [{ itemId: ore, quantity: 100n }] });
  await f.grant(second.id, { gold: 1_000n, stacks: [{ itemId: pelt, quantity: 100n }] });
  const orePile = await created(first, stackBody(ore, 100, 5));
  const peltPile = await created(second, stackBody(pelt, 100, 6));

  for (let round = 0; round < 12; round += 1) {
    const results = await Promise.all([buy(first, peltPile.id, 1, 6), buy(second, orePile.id, 1, 5)]);
    expect(results.map(({ statusCode, body }) => [statusCode, statusCode === 200 ? "" : body])).toEqual([[200, ""], [200, ""]]);
  }
  expect(await f.stackOf(first, pelt)).toBe(12n);
  expect(await f.stackOf(second, ore)).toBe(12n);
  expect(await tradeCount(orePile.id)).toBe(12);
  expect(await tradeCount(peltPile.id)).toBe(12);
  await reconcile(first, second);
}, 60_000);

test("muitas compras parciais concorrentes: só cabem as que somam o estoque, e a taxa total é a da venda inteira", async () => {
  const seller = await f.newAccount();
  const buyers: Owner[] = [];
  for (let index = 0; index < 8; index += 1) buyers.push(await f.newAccount());
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 20n }] });
  for (const buyer of buyers) await f.grant(buyer.id, { gold: 200n });
  const listing = await created(seller, stackBody(ore, 20, 7));

  // Oito compradores de 3 unidades sobre 20: exatamente seis cabem (18) e sobram 2.
  const results = await Promise.all(buyers.map((buyer) => buy(buyer, listing.id, 3, 7)));
  expect(results.filter(({ statusCode }) => statusCode === 200)).toHaveLength(6);
  expect(results.filter(({ statusCode }) => statusCode === 409)).toHaveLength(2);
  expect(await listingRow(listing.id)).toMatchObject({ status: "active", remaining: "2" });
  const totals = await pool.query<{ quantity: string; fees: string; net: string; total: string }>(
    "select sum(quantity)::text as quantity, sum(fee_gold)::text as fees, sum(net_gold)::text as net, sum(total_gold)::text as total from game.market_trades where listing_id = $1", [listing.id]);
  // 18 × 7 = 126 a 5%: 6,3 arredondado para cima = 7, como se fosse uma única compra.
  expect(totals.rows[0]).toEqual({ quantity: "18", fees: "7", net: "119", total: "126" });
  expect(await f.goldOf(seller)).toBe(119n);

  // Um mesmo comprador com várias compras simultâneas e chaves diferentes: todas passam, serializadas pela conta.
  const heavy = await f.newAccount();
  await f.grant(heavy.id, { gold: 100n });
  const lister = buyers[0] ?? heavy;
  await f.grant(lister.id, { stacks: [{ itemId: ore, quantity: 3n }] });
  const own = await created(lister, stackBody(ore, 3, 4));
  const stream = await Promise.all([1, 1, 1].map((quantity) => buy(heavy, own.id, quantity, 4)));
  expect(stream.map(({ statusCode }) => statusCode)).toEqual([200, 200, 200]);
  expect(await f.stackOf(heavy, ore)).toBe(3n);
  expect(await f.goldOf(heavy)).toBe(88n);
  expect(await listingRow(own.id)).toMatchObject({ status: "sold", remaining: "0" });
  await reconcile(seller, heavy, ...buyers);
}, 90_000);
