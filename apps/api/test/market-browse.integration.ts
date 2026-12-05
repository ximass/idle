import { randomUUID } from "node:crypto";
import { marketBrowseList, marketListing, marketPurchaseResult, marketTradesList } from "@medieval-rpg/contracts";
import { Pool } from "pg";
import { z } from "zod";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createApp } from "../src/app.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000, max: 10 });
const dayMs = 24 * 3_600_000;
// Muito depois do relógio dos outros arquivos de integração: os anúncios deles (no máximo 7 dias) já venceram e não entram na
// busca. Cada arquivo do mercado encerra os próprios anúncios no `afterAll`; se uma execução interrompida deixar algum aberto, o
// `beforeAll` avança o relógio para depois dele. Cada teste começa 30 dias depois do anterior, então os anúncios de um teste
// não vazam para o próximo.
let now = Date.UTC(2026, 11, 3) + 100 * dayMs;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

const ore = "copper-ore";
const pelt = "wolf-pelt";
const tusk = "boar-tusk";
const material = "training-material";
const ingot = "copper-ingot";
const fiber = "flax-fiber";

type Amount = string | bigint | number;
const stackBody = (itemId: string, quantity: Amount, unitPriceGold: Amount, durationMs: number = 7 * dayMs) =>
  ({ kind: "stack", itemId, quantity: quantity.toString(), unitPriceGold: unitPriceGold.toString(), durationMs });
const equipmentBody = (equipmentId: string, unitPriceGold: Amount, durationMs: number = 7 * dayMs) =>
  ({ kind: "equipment", equipmentId, unitPriceGold: unitPriceGold.toString(), durationMs });

async function created(owner: Owner, body: object) {
  const response = await f.post(owner, "/market/listings", body);
  expect(response.statusCode, response.body).toBe(201);
  return marketListing.parse(response.json());
}

async function bought(owner: Owner, id: string, quantity: Amount, price: Amount) {
  const response = await f.post(owner, `/market/listings/${id}/purchase`, { quantity: quantity.toString(), expectedUnitPriceGold: price.toString() });
  expect(response.statusCode, response.body).toBe(200);
  return marketPurchaseResult.parse(response.json());
}

const cancelled = async (owner: Owner, id: string) => {
  const response = await f.post(owner, `/market/listings/${id}/cancel`, {});
  expect(response.statusCode, response.body).toBe(200);
};

const leak = /e-?mail|@example\.test|password/i;

async function browsed(owner: Owner, query = "") {
  const response = await f.get(owner, `/market/listings${query}`);
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body).not.toMatch(leak);
  return marketBrowseList.parse(response.json());
}

async function traded(owner: Owner, query = "") {
  const response = await f.get(owner, `/market/trades${query}`);
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  expect(response.body).not.toMatch(leak);
  return marketTradesList.parse(response.json());
}

async function rejected(owner: Owner, path: string) {
  const response = await f.get(owner, path);
  expect(response.statusCode, `${path}: ${response.body}`).toBe(400);
}

const ids = (page: { listings: { id: string }[] }) => page.listings.map(({ id }) => id);

async function usernameOf(owner: Owner) {
  const { rows } = await pool.query<{ username: string }>("select username from game.accounts where id = $1", [owner.id]);
  return rows[0]?.username ?? "";
}

/** Concede uma instância da definição com a raridade e o aprimoramento pedidos e devolve o ID dela. */
async function gear(owner: Owner, definitionId: string, rarity: "common" | "uncommon" | "rare" | "epic" = "common", enhancement = 0) {
  const before = new Set(await f.freeIds(owner, definitionId));
  await f.grant(owner.id, { equipmentGrants: [{ definitionId, rarity }] });
  const id = (await f.freeIds(owner, definitionId)).find((candidate) => !before.has(candidate));
  if (id === undefined) throw new Error("Instância concedida ausente.");
  if (enhancement > 0) await f.seedEnhancement(id, enhancement, BigInt(enhancement));
  return id;
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  const { rows } = await pool.query<{ latest: string | null }>(
    "select (extract(epoch from max(expires_at)) * 1000)::bigint::text as latest from game.market_listings where status = 'active'",
  );
  const latest = rows[0]?.latest;
  if (latest !== null && latest !== undefined) now = Math.max(now, Number(latest) + dayMs);
  app = await createApp(url, { runners: [], now: () => now });
  await app.init();
}, 10_000);

beforeEach(() => {
  now += 30 * dayMs;
});

afterAll(async () => {
  try {
    await f.closeMarketListings();
    await app?.close();
  } finally {
    await pool.end();
  }
});

test("a busca só mostra o que se pode comprar: vencido, cancelado, recolhido e vendido ficam de fora; parcial aparece com o restante", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(seller.id, { stacks: [ore, pelt, tusk, material, ingot, fiber].map((itemId) => ({ itemId, quantity: 100n })) });
  await f.grant(buyer.id, { gold: 10_000n });

  const open = await created(seller, stackBody(ore, 10, 5));
  const partial = await created(seller, stackBody(pelt, 10, 6));
  const sold = await created(seller, stackBody(tusk, 2, 4));
  const toCancel = await created(seller, stackBody(material, 3, 3));
  const toExpire = await created(seller, stackBody(ingot, 3, 2, dayMs));
  const toReclaim = await created(seller, stackBody(fiber, 3, 1, dayMs));
  await bought(buyer, partial.id, 4, 6);
  await bought(buyer, sold.id, 2, 4);
  await cancelled(seller, toCancel.id);

  // Antes do prazo, o anúncio de 1 dia ainda é comprável.
  expect(ids(await browsed(buyer))).toEqual([toReclaim.id, toExpire.id, open.id, partial.id]);

  now += 2 * dayMs;
  await cancelled(seller, toReclaim.id);
  expect((await f.get(seller, "/market/listings/mine")).body).toContain('"status":"reclaimed"');

  const page = await browsed(buyer);
  expect(ids(page)).toEqual([open.id, partial.id]);
  expect(page.nextCursor).toBeNull();
  expect(page.limit).toBe(50);
  const [first, second] = page.listings;
  expect(first).toMatchObject({
    id: open.id, kind: "stack", itemId: ore, equipment: null, status: "active", expired: false, own: false,
    seller: { username: await usernameOf(seller) }, quantityListed: "10", quantityRemaining: "10", quantitySold: "0", unitPriceGold: "5",
  });
  expect(second).toMatchObject({ id: partial.id, quantityListed: "10", quantityRemaining: "6", quantitySold: "4", own: false });
  const raw = z.object({ listings: z.array(z.record(z.string(), z.unknown())) }).parse((await f.get(buyer, "/market/listings")).json());
  expect(Object.keys(raw.listings[0] ?? {}).toSorted()).toEqual([...Object.keys(open), "own"].toSorted());

  // O próprio vendedor vê os mesmos anúncios, marcados como seus.
  const own = await browsed(seller);
  expect(ids(own)).toEqual([open.id, partial.id]);
  expect(own.listings.every((listing) => listing.own)).toBe(true);
});

test("filtros de pilha: kind e itemId; o menor preço de um item sai de itemId com limit=1", async () => {
  const sellerA = await f.newAccount();
  const sellerB = await f.newAccount();
  const viewer = await f.newAccount();
  await f.grant(sellerA.id, { stacks: [{ itemId: ore, quantity: 50n }, { itemId: pelt, quantity: 50n }] });
  await f.grant(sellerB.id, { stacks: [{ itemId: ore, quantity: 50n }] });
  await f.grant(viewer.id, { gold: 1_000n });
  const expensive = await created(sellerA, stackBody(ore, 5, 9));
  const cheap = await created(sellerB, stackBody(ore, 20, 4));
  const other = await created(sellerA, stackBody(pelt, 5, 2));
  const boots = await created(sellerA, equipmentBody(await gear(sellerA, "training-boots"), 1));

  expect(ids(await browsed(viewer))).toEqual([boots.id, other.id, cheap.id, expensive.id]);
  expect(ids(await browsed(viewer, "?kind=stack"))).toEqual([other.id, cheap.id, expensive.id]);
  expect(ids(await browsed(viewer, "?kind=equipment"))).toEqual([boots.id]);
  expect(ids(await browsed(viewer, `?itemId=${ore}`))).toEqual([cheap.id, expensive.id]);
  expect(ids(await browsed(viewer, `?kind=stack&itemId=${pelt}`))).toEqual([other.id]);
  expect(ids(await browsed(viewer, "?itemId=nao-existe"))).toEqual([]);
  expect(ids(await browsed(sellerA, `?itemId=${ore}`))).toEqual([cheap.id, expensive.id]);
  expect((await browsed(sellerA, `?itemId=${ore}`)).listings.map(({ own }) => own)).toEqual([false, true]);

  // Preço de referência: a primeira linha de `itemId` + `limit=1` é o menor preço comprável.
  const lowest = await browsed(viewer, `?itemId=${ore}&limit=1`);
  expect(lowest.listings.map(({ id, unitPriceGold }) => [id, unitPriceGold])).toEqual([[cheap.id, "4"]]);
  expect(lowest.limit).toBe(1);
  expect(lowest.nextCursor).not.toBeNull();
  await bought(viewer, cheap.id, 20, 4);
  expect((await browsed(viewer, `?itemId=${ore}&limit=1`)).listings.map(({ unitPriceGold }) => unitPriceGold)).toEqual(["9"]);
  expect(ids(await browsed(viewer, `?itemId=${ore}`))).toEqual([expensive.id]);
});

test("filtros de equipamento: definição, slot, classe (D-311), raridade, aprimoramento e nível", async () => {
  const seller = await f.newAccount();
  const viewer = await f.newAccount();
  const sword = await created(seller, equipmentBody(await gear(seller, "training-sword", "epic"), 10));
  const staff = await created(seller, equipmentBody(await gear(seller, "apprentice-staff", "rare", 3), 20));
  const mace = await created(seller, equipmentBody(await gear(seller, "acolyte-mace"), 30));
  const boots = await created(seller, equipmentBody(await gear(seller, "training-boots", "uncommon", 10), 40));
  const cap = await created(seller, equipmentBody(await gear(seller, "iron-cap", "rare", 5), 50));
  const amulet = await created(seller, equipmentBody(await gear(seller, "fang-amulet"), 60));
  const axe = await created(seller, equipmentBody(await gear(seller, "tuskbreaker-axe"), 70));
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 5n }] });
  await created(seller, stackBody(ore, 5, 1));
  const all = [sword, staff, mace, boots, cap, amulet, axe].map(({ id }) => id);

  const filtered = async (query: string) => ids(await browsed(viewer, `?${query}`));
  const only = (...picked: { id: string }[]) => picked.map(({ id }) => id);

  expect(await filtered("kind=equipment")).toEqual(all);
  expect(await filtered("definitionId=iron-cap")).toEqual(only(cap));
  expect(await filtered("definitionId=nao-existe")).toEqual([]);
  expect(await filtered("slot=main-hand")).toEqual(only(sword, staff, mace, axe));
  expect(await filtered("slot=head")).toEqual(only(cap));
  expect(await filtered("slot=neck")).toEqual(only(amulet));
  // D-311: o cajado do Mago serve ao Clérigo e a maça do Clérigo serve ao Mago.
  expect(await filtered("classId=mage")).toEqual(only(staff, mace, boots, amulet));
  expect(await filtered("classId=cleric")).toEqual(only(staff, mace, boots, amulet));
  expect(await filtered("classId=warrior")).toEqual(only(sword, boots, cap, amulet, axe));
  expect(await filtered("classId=rogue")).toEqual(only(boots, amulet));
  expect(await filtered("classId=mage&slot=main-hand&maxRequiredLevel=1")).toEqual(only(staff, mace));
  expect(await filtered("rarity=rare")).toEqual(only(staff, cap));
  expect(await filtered("rarity=epic")).toEqual(only(sword));
  expect(await filtered("rarity=uncommon")).toEqual(only(boots));
  expect(await filtered("rarity=common")).toEqual(only(mace, amulet, axe));
  expect(await filtered("minEnhancement=3")).toEqual(only(staff, boots, cap));
  expect(await filtered("maxEnhancement=3")).toEqual(only(sword, staff, mace, amulet, axe));
  expect(await filtered("minEnhancement=3&maxEnhancement=5")).toEqual(only(staff, cap));
  expect(await filtered("minEnhancement=0&maxEnhancement=0")).toEqual(only(sword, mace, amulet, axe));
  expect(await filtered("minEnhancement=10")).toEqual(only(boots));
  expect(await filtered("maxRequiredLevel=1")).toEqual(only(sword, staff, mace));
  expect(await filtered("maxRequiredLevel=2")).toEqual(only(sword, staff, mace, boots));
  expect(await filtered("maxRequiredLevel=6")).toEqual(only(sword, staff, mace, boots, cap, amulet));
  expect(await filtered("maxRequiredLevel=10")).toEqual(all);
  expect(await filtered("classId=warrior&rarity=rare&maxRequiredLevel=3&minEnhancement=5")).toEqual(only(cap));
  expect(await filtered("kind=equipment&slot=main-hand&rarity=common")).toEqual(only(mace, axe));

  // Sem nenhuma definição que case, a página é vazia e sem próximo cursor.
  const none = await browsed(viewer, "?classId=mage&slot=head&maxRequiredLevel=1");
  expect(none).toEqual({ listings: [], nextCursor: null, limit: 50 });
  expect(await filtered("definitionId=iron-cap&classId=mage")).toEqual([]);
  expect(await filtered("definitionId=iron-cap&maxRequiredLevel=2")).toEqual([]);
  expect(await filtered("rarity=epic&classId=mage")).toEqual([]);

  const row = (await browsed(viewer, "?definitionId=apprentice-staff")).listings[0];
  expect(row).toMatchObject({
    kind: "equipment", itemId: null, own: false,
    equipment: { available: true, definitionId: "apprentice-staff", rarity: "rare", enhancementLevel: 3, slot: "main-hand", minimumLevel: 1 },
  });
  expect(row?.equipment?.available && row.equipment.classes.toSorted()).toEqual(["cleric", "mage"]);
});

test("ordenação por preço e ID e paginação keyset estável, inclusive com preços iguais", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(buyer.id, { gold: 10_000n });
  const bootIds: string[] = [];
  for (let index = 0; index < 10; index += 1) bootIds.push(await gear(seller, "training-boots"));
  const prices = [7, 7, 7, 7, 7, 7, 3, 3, 9, 9];
  const listings = [];
  for (const [index, price] of prices.entries()) listings.push(await created(seller, equipmentBody(bootIds[index] ?? "", price)));
  const expected = listings.toSorted((a, b) => Number(a.unitPriceGold) - Number(b.unitPriceGold) || (a.id < b.id ? -1 : 1)).map(({ id }) => id);

  const full = await browsed(buyer, "?kind=equipment");
  expect(ids(full)).toEqual(expected);
  expect(full.nextCursor).toBeNull();
  expect((await browsed(buyer, "?kind=equipment&limit=10")).nextCursor).toBeNull();

  const first = await browsed(buyer, "?kind=equipment&limit=3");
  expect(ids(first)).toEqual(expected.slice(0, 3));
  expect(first.limit).toBe(3);
  expect(first.nextCursor).not.toBeNull();
  // Comprar um anúncio da página já lida não desloca nem repete os seguintes.
  await bought(buyer, expected[0] ?? "", 1, first.listings[0]?.unitPriceGold ?? "0");

  const second = await browsed(buyer, `?kind=equipment&limit=3&cursor=${first.nextCursor}`);
  expect(ids(second)).toEqual(expected.slice(3, 6));
  const third = await browsed(buyer, `?kind=equipment&limit=3&cursor=${second.nextCursor}`);
  expect(ids(third)).toEqual(expected.slice(6, 9));
  const last = await browsed(buyer, `?kind=equipment&limit=3&cursor=${third.nextCursor}`);
  expect(ids(last)).toEqual(expected.slice(9));
  expect(last.nextCursor).toBeNull();
  expect(new Set([...ids(first), ...ids(second), ...ids(third), ...ids(last)]).size).toBe(10);
  expect(ids(await browsed(buyer, "?kind=equipment"))).toEqual(expected.slice(1));

  // A paginação continua valendo com filtros (a mesma consulta, com o cursor do filtro) e com o limite máximo.
  const filteredFirst = await browsed(buyer, "?slot=feet&limit=4");
  const filteredSecond = await browsed(buyer, `?slot=feet&limit=4&cursor=${filteredFirst.nextCursor}`);
  expect([...ids(filteredFirst), ...ids(filteredSecond)]).toEqual(expected.slice(1, 9));
  expect((await browsed(buyer, "?limit=100")).limit).toBe(100);

  // Cursor além do fim: página vazia, não erro.
  const beyond = Buffer.from(`999999.${listings[0]?.id}`).toString("base64url");
  expect(await browsed(buyer, `?cursor=${beyond}`)).toEqual({ listings: [], nextCursor: null, limit: 50 });
});

test("parâmetros e cursores malformados respondem 400; sem sessão, 401", async () => {
  const viewer = await f.newAccount();
  await f.grant(viewer.id, { stacks: [{ itemId: ore, quantity: 5n }] });
  const listing = await created(viewer, stackBody(ore, 5, 3));
  const real = Buffer.from(`3.${listing.id}`).toString("base64url");
  expect(ids(await browsed(viewer, `?cursor=${real}`))).toEqual([]);

  const encode = (text: string) => Buffer.from(text).toString("base64url");
  const badCursors = [
    "", "!!!", "abc", encode("x.y"), encode("3"), encode(`3.${listing.id}.extra`), encode(`03.${listing.id}`), encode(`0.${listing.id}`),
    encode(`-3.${listing.id}`), encode(`3.${randomUUID()}`), encode(`99999999999999999999.${listing.id}`),
    encode(`9223372036854775808.${listing.id}`), encode(`3.${listing.id}\n`), encode(`1.${Date.now()}.${listing.id}`), "a".repeat(300),
  ];
  for (const cursor of badCursors) await rejected(viewer, `/market/listings?cursor=${cursor}`);
  // Cursor de outro endpoint (anúncios da conta e histórico) não vale na busca, e vice-versa.
  const mineCursor = encode(`0.${now}.${listing.id}`);
  await rejected(viewer, `/market/listings?cursor=${mineCursor}`);
  await rejected(viewer, `/market/trades?cursor=${encode(`${now}.${listing.id}.x`)}`);
  await rejected(viewer, `/market/trades?cursor=${encode(`-1.${listing.id}`)}`);
  await rejected(viewer, "/market/trades?cursor=abc");

  const badQueries = [
    "kind=other", "kind=", "slot=foot", "classId=druid", "rarity=mythic", "minEnhancement=11", "maxEnhancement=11", "minEnhancement=-1",
    "minEnhancement=abc", "minEnhancement=1.5", "minEnhancement=1e1", "minEnhancement=", "maxRequiredLevel=0", "maxRequiredLevel=-1",
    "maxRequiredLevel=x", "minEnhancement=5&maxEnhancement=4", "limit=0", "limit=101", "limit=abc", "limit=", "limit=2.5", "limit=-1",
    "foo=bar", `itemId=${"a".repeat(129)}`, "itemId=", "definitionId=", "kind=stack&slot=head", "kind=stack&classId=mage", "kind=stack&rarity=rare",
    "kind=stack&definitionId=iron-cap", "kind=stack&minEnhancement=1", "kind=equipment&itemId=copper-ore", `itemId=${ore}&slot=head`,
    `itemId=${ore}&maxRequiredLevel=3`, "kind=stack&kind=equipment", "slot=head&slot=feet", "limit=1&limit=2",
  ];
  for (const query of badQueries) await rejected(viewer, `/market/listings?${query}`);

  const badTrades = ["role=other", "role=", "role=buyer&role=seller", "limit=0", "limit=101", "limit=abc", "foo=bar", "kind=stack", "cursor="];
  for (const query of badTrades) await rejected(viewer, `/market/trades?${query}`);

  for (const path of ["/market/listings", "/market/trades", "/market/listings?itemId=copper-ore&limit=1"]) {
    expect((await app?.inject({ method: "GET", url: path }))?.statusCode, path).toBe(401);
    expect((await app?.inject({ method: "GET", url: path, headers: { authorization: "Bearer invalido" } }))?.statusCode, path).toBe(401);
  }
});

test("histórico: compras e vendas da conta, papel, contraparte, item, filtro, paginação e isolamento", async () => {
  const a = await f.newAccount();
  const b = await f.newAccount();
  const c = await f.newAccount();
  const [nameA, nameB, nameC] = [await usernameOf(a), await usernameOf(b), await usernameOf(c)];
  await f.grant(a.id, { gold: 10_000n, stacks: [{ itemId: ore, quantity: 100n }] });
  await f.grant(b.id, { gold: 10_000n, stacks: [{ itemId: tusk, quantity: 100n }] });
  await f.grant(c.id, { gold: 10_000n, stacks: [{ itemId: pelt, quantity: 100n }] });

  const oreListing = await created(a, stackBody(ore, 40, 5));
  const bootsListing = await created(b, equipmentBody(await gear(b, "training-boots", "uncommon"), 20));
  const peltListing = await created(c, stackBody(pelt, 10, 3));
  const tuskListing = await created(b, stackBody(tusk, 10, 2));

  // A vende minério a B e a C; compra botas de B e pele de C. Entre B e C ocorre uma compra que não envolve A.
  const steps: [Owner, string, Amount, Amount][] = [
    [b, oreListing.id, 3, 5], [c, oreListing.id, 2, 5], [a, bootsListing.id, 1, 20], [a, peltListing.id, 4, 3], [c, tuskListing.id, 5, 2],
  ];
  const results = [];
  for (const [buyer, id, quantity, price] of steps) {
    now += 1_000;
    results.push(await bought(buyer, id, quantity, price));
  }
  // Quatro compras no mesmo instante, para o desempate por ID.
  now += 1_000;
  for (let index = 0; index < 4; index += 1) results.push(await bought(b, oreListing.id, 1, 5));
  const tradeIds = results.map(({ trade }) => trade.id);
  const aTradeIds = [0, 1, 2, 3, 5, 6, 7, 8].map((index) => tradeIds[index] ?? "");

  const history = await traded(a);
  expect(history.limit).toBe(50);
  expect(history.nextCursor).toBeNull();
  expect(history.trades).toHaveLength(8);
  expect(new Set(history.trades.map(({ id }) => id))).toEqual(new Set(aTradeIds));
  const sorted = history.trades.toSorted((x, y) => Date.parse(y.createdAt) - Date.parse(x.createdAt) || (x.id < y.id ? 1 : -1));
  expect(history.trades.map(({ id }) => id)).toEqual(sorted.map(({ id }) => id));

  const byId = new Map(history.trades.map((trade) => [trade.id, trade]));
  const tradeOf = (index: number) => byId.get(tradeIds[index] ?? "");
  expect(tradeOf(0)).toMatchObject({
    role: "seller", counterparty: { username: nameB }, kind: "stack", itemId: ore, equipment: null, listingId: oreListing.id, quantity: "3",
    unitPriceGold: "5", totalGold: "15", feeGold: "1", netGold: "14", createdAt: results[0]?.trade.createdAt,
  });
  expect(tradeOf(1)).toMatchObject({ role: "seller", counterparty: { username: nameC }, itemId: ore, quantity: "2" });
  expect(tradeOf(2)).toMatchObject({
    role: "buyer", counterparty: { username: nameB }, kind: "equipment", itemId: null, listingId: bootsListing.id, quantity: "1",
    equipment: { definitionId: "training-boots", rarity: "uncommon" }, totalGold: "20", feeGold: "1", netGold: "19",
  });
  expect(tradeOf(3)).toMatchObject({ role: "buyer", counterparty: { username: nameC }, kind: "stack", itemId: pelt, quantity: "4", totalGold: "12" });
  expect(Object.keys(tradeOf(2)?.counterparty ?? {})).toEqual(["username"]);

  // Compra entre B e C: fora do histórico de A, dentro dos de B e C, com o papel de cada um.
  expect(byId.has(tradeIds[4] ?? "")).toBe(false);
  const historyC = await traded(c);
  expect(historyC.trades.find(({ id }) => id === tradeIds[4])).toMatchObject({ role: "buyer", counterparty: { username: nameB }, itemId: tusk });
  expect(historyC.trades.find(({ id }) => id === tradeIds[1])).toMatchObject({ role: "buyer", counterparty: { username: nameA }, itemId: ore });
  expect(historyC.trades.find(({ id }) => id === tradeIds[3])).toMatchObject({ role: "seller", counterparty: { username: nameA }, itemId: pelt });
  expect(historyC.trades).toHaveLength(3);
  const historyB = await traded(b);
  expect(historyB.trades.find(({ id }) => id === tradeIds[4])).toMatchObject({ role: "seller", counterparty: { username: nameC } });
  expect(historyB.trades.find(({ id }) => id === tradeIds[2])).toMatchObject({ role: "seller", counterparty: { username: nameA }, kind: "equipment" });
  expect(historyB.trades).toHaveLength(1 + 1 + 1 + 4 + 0);
  expect(new Set(historyB.trades.map(({ role }) => role))).toEqual(new Set(["buyer", "seller"]));

  // Conta sem negociações recebe uma lista vazia.
  expect(await traded(await f.newAccount())).toEqual({ trades: [], nextCursor: null, limit: 50 });

  // Filtro por papel.
  const asSeller = await traded(a, "?role=seller");
  expect(asSeller.trades.every(({ role }) => role === "seller")).toBe(true);
  expect(asSeller.trades.map(({ id }) => id)).toEqual(history.trades.filter(({ role }) => role === "seller").map(({ id }) => id));
  expect(asSeller.trades).toHaveLength(6);
  const asBuyer = await traded(a, "?role=buyer");
  expect(asBuyer.trades.map(({ id }) => id)).toEqual(history.trades.filter(({ role }) => role === "buyer").map(({ id }) => id));
  expect(asBuyer.trades).toHaveLength(2);

  // Paginação por keyset, com e sem filtro, cobre tudo uma única vez, mesmo com compras no mesmo instante.
  for (const [query, expected] of [["", history.trades], ["role=seller&", asSeller.trades], ["role=buyer&", asBuyer.trades]] as const) {
    for (const limit of [1, 2, 3]) {
      const collected: string[] = [];
      let cursor: string | null = null;
      for (let guard = 0; guard < 20; guard += 1) {
        const page = await traded(a, `?${query}limit=${limit}${cursor === null ? "" : `&cursor=${cursor}`}`);
        expect(page.limit).toBe(limit);
        expect(page.trades.length).toBeLessThanOrEqual(limit);
        collected.push(...page.trades.map(({ id }) => id));
        cursor = page.nextCursor;
        if (cursor === null) break;
        expect(page.trades).toHaveLength(limit);
      }
      expect(cursor).toBeNull();
      expect(collected).toEqual(expected.map(({ id }) => id));
    }
  }
  // Uma compra nova entre duas leituras entra no topo e não desloca a página seguinte.
  const firstPage = await traded(a, "?limit=3");
  now += 1_000;
  const extra = await bought(b, oreListing.id, 1, 5);
  const nextPage = await traded(a, `?limit=3&cursor=${firstPage.nextCursor}`);
  expect(nextPage.trades.map(({ id }) => id)).toEqual(history.trades.slice(3, 6).map(({ id }) => id));
  expect((await traded(a, "?limit=1")).trades[0]?.id).toBe(extra.trade.id);
});

test("o histórico mostra o equipamento congelado do anúncio, mesmo depois de o comprador destruir a instância", async () => {
  const seller = await f.newAccount();
  const buyer = await f.newAccount();
  await f.grant(buyer.id, { gold: 1_000n });
  const recycled = await gear(seller, "iron-cap", "epic", 2);
  const sold = await gear(seller, "training-boots", "rare");
  const intact = await gear(seller, "training-sword", "uncommon", 1);
  const listings = [
    await created(seller, equipmentBody(recycled, 10)),
    await created(seller, equipmentBody(sold, 11)),
    await created(seller, equipmentBody(intact, 12)),
  ];
  for (const listing of listings) {
    now += 1_000;
    await bought(buyer, listing.id, 1, listing.unitPriceGold);
  }
  expect((await f.recycle(buyer, recycled)).statusCode).toBeLessThan(300);
  expect((await f.sellToNpc(buyer, sold)).statusCode).toBeLessThan(300);

  for (const [owner, role, counterparty] of [[buyer, "buyer", seller], [seller, "seller", buyer]] as const) {
    const { trades } = await traded(owner);
    expect(trades.map(({ listingId }) => listingId)).toEqual(listings.toReversed().map(({ id }) => id));
    expect(trades.map(({ equipment }) => equipment)).toEqual([
      { definitionId: "training-sword", rarity: "uncommon", enhancementLevel: 1 },
      { definitionId: "training-boots", rarity: "rare", enhancementLevel: 0 },
      { definitionId: "iron-cap", rarity: "epic", enhancementLevel: 2 },
    ]);
    expect(trades.every((trade) => trade.role === role && trade.counterparty.username !== "" && trade.itemId === null && trade.kind === "equipment")).toBe(true);
    expect(trades[0]?.counterparty.username).toBe(await usernameOf(counterparty));
  }
  await f.expectCustodyConsistent(seller.id);
  await f.expectEquipmentHistoryConsistent(buyer.id);
});
