import { randomUUID } from "node:crypto";
import { marketListing, marketMineList } from "@medieval-rpg/contracts";
import { currentInventoryContent, enhancementDustItemId, marketRules } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createApp } from "../src/app.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 3);
const dayMs = 24 * 3_600_000;
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

const ore = "copper-ore";
const pelt = "wolf-pelt";
const tusk = "boar-tusk";

const stackBody = (itemId: string, quantity: string | bigint | number, unitPriceGold: string | bigint | number = "7", durationMs: number = dayMs) =>
  ({ kind: "stack", itemId, quantity: quantity.toString(), unitPriceGold: unitPriceGold.toString(), durationMs });
const equipmentBody = (equipmentId: string, unitPriceGold: string | bigint | number = "50", durationMs: number = 3 * dayMs) =>
  ({ kind: "equipment", equipmentId, unitPriceGold: unitPriceGold.toString(), durationMs });

const list = (owner: Owner, body: object, key?: string | null) => f.post(owner, "/market/listings", body, key);
const cancel = (owner: Owner, id: string, key?: string | null) => f.post(owner, `/market/listings/${id}/cancel`, {}, key);
const mine = (owner: Owner, query = "") => f.get(owner, `/market/listings/mine${query}`);

async function created(owner: Owner, body: object) {
  const response = await list(owner, body);
  expect(response.statusCode, response.body).toBe(201);
  return marketListing.parse(response.json());
}

async function mineOf(owner: Owner, query = "") {
  const response = await mine(owner, query);
  expect(response.statusCode, response.body).toBe(200);
  return marketMineList.parse(response.json());
}

async function operationCount(accountId: string, kind: string) {
  const { rows } = await pool.query<{ total: number }>(
    "select count(*)::int as total from game.economy_operations where account_id = $1 and kind = $2", [accountId, kind]);
  return rows[0]?.total ?? 0;
}

async function holder(equipmentId: string) {
  const { rows } = await pool.query<{ account_id: string | null; custody_listing_id: string | null }>(
    "select account_id, custody_listing_id from game.equipment_instances where id = $1", [equipmentId]);
  return rows[0];
}

/** Concede e devolve a primeira instância livre da definição. */
async function boots(owner: Owner, count = 1) {
  await f.grant(owner.id, { equipmentGrants: Array.from({ length: count }, () => "training-boots") });
  const ids = await f.freeIds(owner, "training-boots");
  expect(ids.length).toBeGreaterThanOrEqual(count);
  return ids;
}

async function reconcile(...owners: Owner[]) {
  for (const owner of owners) await f.expectLedgerMatchesBalances(owner.id);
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

test("anunciar uma pilha move o estoque para a custódia, fixa taxa e regras e registra o ledger", async () => {
  const seller = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 100n }] });

  const listing = await created(seller, stackBody(ore, 10, 7));
  expect(listing).toMatchObject({
    kind: "stack", itemId: ore, equipment: null, quantityListed: "10", quantityRemaining: "10", quantityReturned: "0", quantitySold: "0",
    unitPriceGold: "7", feeBps: marketRules.feeBps, rulesVersion: marketRules.version, status: "active", expired: false,
    createdAt: new Date(epoch).toISOString(), expiresAt: new Date(epoch + dayMs).toISOString(), closedAt: null,
    // 10 × 7 = 70; a taxa arredonda para cima sobre o total (3,5 → 4).
    fullSale: { totalGold: "70", feeGold: "4", netGold: "66" },
  });
  expect(listing.seller.username).toMatch(/^u[0-9a-f]{14}$/);
  expect(await f.stackOf(seller, ore)).toBe(90n);
  expect((await f.inventoryOf(seller)).stacks.find(({ itemId }) => itemId === ore)?.quantity).toBe("90");

  const row = await pool.query("select quantity_remaining::text as remaining, fee_bps, rules_version, status from game.market_listings where id = $1", [listing.id]);
  expect(row.rows).toEqual([{ remaining: "10", fee_bps: 500, rules_version: marketRules.version, status: "active" }]);
  await reconcile(seller);
}, 15_000);

test("replay com a mesma chave devolve a mesma resposta sem novo efeito, e a chave com outro corpo responde 409", async () => {
  const seller = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 100n }] });
  const key = randomUUID();

  const first = await list(seller, stackBody(ore, 10, 7), key);
  const second = await list(seller, stackBody(ore, 10, 7), key);
  expect(first.statusCode).toBe(201);
  expect(second.statusCode).toBe(201);
  expect(second.json()).toEqual(first.json());
  expect(await f.stackOf(seller, ore)).toBe(90n);
  expect(await operationCount(seller.id, "market-list")).toBe(1);

  for (const body of [stackBody(ore, 11, 7), stackBody(ore, 10, 8), stackBody(ore, 10, 7, 3 * dayMs), stackBody(pelt, 10, 7)]) {
    expect((await list(seller, body, key)).statusCode).toBe(409);
  }
  expect(await f.stackOf(seller, ore)).toBe(90n);

  // A repetição do cancelamento devolve o mesmo resultado, mesmo depois do encerramento, e a chave com outro anúncio é recusada.
  const { id } = marketListing.parse(first.json());
  const cancelKey = randomUUID();
  const cancelled = await cancel(seller, id, cancelKey);
  expect(cancelled.statusCode).toBe(200);
  const replay = await cancel(seller, id, cancelKey);
  expect(replay.statusCode).toBe(200);
  expect(replay.json()).toEqual(cancelled.json());
  expect(await f.stackOf(seller, ore)).toBe(100n);
  expect(await operationCount(seller.id, "market-cancel")).toBe(1);
  expect((await cancel(seller, await f.newId(), cancelKey)).statusCode).toBe(409);
  await reconcile(seller);
}, 15_000);

test("criar e cancelar exigem chave de idempotência, e o corpo e a consulta respeitam os contratos", async () => {
  const seller = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 100n }] });
  const [boot] = await boots(seller);
  if (boot === undefined) throw new Error("Botas ausentes.");
  expect((await list(seller, stackBody(ore, 1), null)).statusCode).toBe(400);
  expect((await cancel(seller, randomUUID(), null)).statusCode).toBe(400);
  expect((await f.post(seller, "/market/listings", stackBody(ore, 1), "nao-e-uuid")).statusCode).toBe(400);
  expect((await f.post(seller, "/market/listings/nao-e-uuid/cancel", {})).statusCode).toBe(400);
  expect((await f.api().inject({ method: "POST", url: "/market/listings", payload: stackBody(ore, 1), headers: { "idempotency-key": randomUUID() } })).statusCode).toBe(401);

  // Corpo inválido: duração fora das regras, preço ou quantidade não canônicos, zero, acima de bigint e campos extras.
  const invalid = [
    stackBody(ore, 1, 7, 1_000), stackBody(ore, 1, 7, 2 * dayMs), stackBody(ore, 1, 7, 0), stackBody(ore, 1, 7, -dayMs),
    stackBody(ore, 1, "0"), stackBody(ore, 1, "07"), stackBody(ore, 1, "-1"), stackBody(ore, 1, "1.5"), stackBody(ore, 1, "abc"),
    stackBody(ore, "0"), stackBody(ore, "01"), stackBody(ore, "-3"), stackBody(ore, "9223372036854775808"),
    stackBody(ore, 1, "9223372036854775808"), { ...stackBody(ore, 1), extra: true }, { ...equipmentBody(boot), quantity: "1" },
    { ...stackBody(ore, 1), durationMs: 1.5 }, { kind: "stack", itemId: ore, quantity: "1", unitPriceGold: "7" },
    { kind: "bundle", itemId: ore }, equipmentBody("nao-e-uuid"), equipmentBody(boot, "0"),
    // quantidade × preço acima do limite de armazenamento (2^62 × 2 = 2^63).
    stackBody(ore, 4_611_686_018_427_387_904n, 2), stackBody(ore, 3_037_000_500n, 3_037_000_500n),
  ];
  for (const body of invalid) {
    const response = await list(seller, body);
    expect([response.statusCode, JSON.stringify(body)]).toEqual([400, JSON.stringify(body)]);
  }
  expect((await list(seller, stackBody("item-que-nao-existe", 1))).statusCode).toBe(404);
  expect((await f.get(seller, "/market/listings/mine?limit=0")).statusCode).toBe(400);
  expect((await f.get(seller, "/market/listings/mine?limit=101")).statusCode).toBe(400);
  expect((await f.get(seller, "/market/listings/mine?cursor=%25%25")).statusCode).toBe(400);
  expect((await f.get(seller, `/market/listings/mine?cursor=${Buffer.from("x.y.z").toString("base64url")}`)).statusCode).toBe(400);
  // Instante fora do intervalo de `Date`: recusado como cursor inválido, não como erro interno.
  const outOfRangeCursor = Buffer.from("0.9000000000000000.0190f5a0-0000-7000-8000-000000000000").toString("base64url");
  expect((await f.get(seller, `/market/listings/mine?cursor=${outOfRangeCursor}`)).statusCode).toBe(400);
  expect((await f.get(seller, "/market/listings/mine?outro=1")).statusCode).toBe(400);
  expect((await mineOf(seller)).listings).toEqual([]);
  expect(await f.stackOf(seller, ore)).toBe(100n);
  expect(await operationCount(seller.id, "market-list")).toBe(0);
  await reconcile(seller);
}, 20_000);

test("anunciar recusa o que a conta não pode anunciar: estoque insuficiente, item de outra conta e equipamento equipado", async () => {
  const seller = await f.newAccount();
  const other = await f.newAccount();
  const warrior = await f.newCharacter(seller);
  await f.setLevel(warrior, 2);
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 5n }] });
  const [worn] = await boots(seller, 2);
  const [stranger] = await boots(other);
  if (worn === undefined || stranger === undefined) throw new Error("Botas ausentes.");
  expect((await f.equip(seller, warrior, "feet", worn)).statusCode).toBe(204);

  expect((await list(seller, stackBody(ore, 6))).statusCode).toBe(409);
  expect((await list(seller, stackBody(pelt, 1))).statusCode).toBe(409);
  expect(await f.stackOf(seller, ore)).toBe(5n);

  const equipped = await list(seller, equipmentBody(worn));
  expect(equipped.statusCode).toBe(409);
  expect(JSON.stringify(equipped.json())).toContain("Desequipe");
  expect((await holder(worn))?.account_id).toBe(seller.id);

  expect((await list(seller, equipmentBody(stranger))).statusCode).toBe(404);
  expect((await list(seller, equipmentBody(await f.newId()))).statusCode).toBe(404);
  expect((await holder(stranger))?.account_id).toBe(other.id);

  // Depois de desequipar, o mesmo item pode ser anunciado.
  expect((await f.unequip(seller, warrior, "feet")).statusCode).toBe(204);
  expect((await list(seller, equipmentBody(worn))).statusCode).toBe(201);
  expect((await mineOf(seller)).listings).toHaveLength(1);
  await reconcile(seller, other);
}, 20_000);

test("anunciar a pilha inteira zera o estoque, e o item pode ser o pó de aprimoramento (D-320)", async () => {
  const seller = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: enhancementDustItemId, quantity: 12n }] });
  const listing = await created(seller, stackBody(enhancementDustItemId, 12, 3));
  expect(listing).toMatchObject({ itemId: enhancementDustItemId, quantityRemaining: "12", fullSale: { totalGold: "36", feeGold: "2", netGold: "34" } });
  expect(await f.stackOf(seller, enhancementDustItemId)).toBe(0n);
  const stock = await pool.query("select quantity::text from game.inventory_stacks where account_id = $1 and item_id = $2", [seller.id, enhancementDustItemId]);
  expect(stock.rows).toEqual([{ quantity: "0" }]);
  expect(currentInventoryContent.stackIds).toContain(enhancementDustItemId);
  await reconcile(seller);
}, 15_000);

test("quantidades acima da precisão de Number seguem exatas em BigInt no estoque, no anúncio e na devolução", async () => {
  const seller = await f.newAccount();
  const large = 9_007_199_254_740_993n;
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: large }] });
  const listing = await created(seller, stackBody(ore, large - 1n, 1));
  expect(listing).toMatchObject({ quantityListed: (large - 1n).toString(), fullSale: { totalGold: (large - 1n).toString() } });
  expect(await f.stackOf(seller, ore)).toBe(1n);
  expect((await cancel(seller, listing.id)).statusCode).toBe(200);
  expect(await f.stackOf(seller, ore)).toBe(large);
  await reconcile(seller);
}, 15_000);

test("um segundo anúncio da mesma pilha é recusado, inclusive em duas criações concorrentes; outra pilha e outra conta seguem livres", async () => {
  const seller = await f.newAccount();
  const rival = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 100n }, { itemId: pelt, quantity: 10n }] });
  await f.grant(rival.id, { stacks: [{ itemId: ore, quantity: 10n }] });

  const first = await created(seller, stackBody(ore, 10));
  const second = await list(seller, stackBody(ore, 5));
  expect(second.statusCode).toBe(409);
  expect(JSON.stringify(second.json())).toContain("anúncio");
  expect(await f.stackOf(seller, ore)).toBe(90n);
  await created(seller, stackBody(pelt, 2));
  await created(rival, stackBody(ore, 10));

  const results = await Promise.all([list(seller, stackBody(tusk, 1)), list(seller, stackBody(tusk, 1))]);
  expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([409, 409]); // sem estoque do item: ambas recusadas

  await f.grant(seller.id, { stacks: [{ itemId: tusk, quantity: 20n }] });
  const race = await Promise.all([list(seller, stackBody(tusk, 5)), list(seller, stackBody(tusk, 5, 9))]);
  expect(race.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  expect(await f.stackOf(seller, tusk)).toBe(15n);
  const active = await pool.query("select count(*)::int as total from game.market_listings where seller_account_id = $1 and item_id = $2 and status = 'active'", [seller.id, tusk]);
  expect(active.rows).toEqual([{ total: 1 }]);
  expect(first.status).toBe("active");
  await reconcile(seller, rival);
}, 25_000);

test("o equipamento anunciado sai do inventário e de qualquer uso: equipar, aprimorar, reciclar, vender ao NPC e a captura do catálogo", async () => {
  const seller = await f.newAccount();
  const warrior = await f.newCharacter(seller);
  const mage = await f.newCharacter(seller, "mage", 2);
  await f.setLevel(warrior, 2);
  await f.setLevel(mage, 2);
  await f.grant(seller.id, { gold: 500n, stacks: [{ itemId: enhancementDustItemId, quantity: 50n }], equipmentGrants: [{ definitionId: "iron-cap", rarity: "rare" }] });
  const [bootsId] = await boots(seller);
  const [cap] = await f.freeIds(seller, "iron-cap");
  if (bootsId === undefined || cap === undefined) throw new Error("Equipamentos ausentes.");
  await f.seedEnhancement(bootsId, 3, 12n);

  const listing = await created(seller, equipmentBody(bootsId, 80));
  expect(listing).toMatchObject({ kind: "equipment", itemId: null, quantityListed: "1", quantityRemaining: "1", status: "active", fullSale: { totalGold: "80", feeGold: "4", netGold: "76" } });
  expect(await holder(bootsId)).toEqual({ account_id: null, custody_listing_id: listing.id });

  // Fora do inventário, da lista de aprimoramento, da reciclagem, do catálogo do Mercador e dos slots.
  const inventory = await f.inventoryOf(seller);
  expect(inventory.equipment.map(({ id }) => id)).not.toContain(bootsId);
  expect(inventory.unavailableEquipment.map(({ id }) => id)).not.toContain(bootsId);
  expect((await f.equip(seller, warrior, "feet", bootsId)).statusCode).toBe(404);
  expect((await f.equip(seller, mage, "feet", bootsId)).statusCode).toBe(404);
  expect((await f.get(seller, `/blacksmith/enhancement/${bootsId}`)).statusCode).toBe(404);
  expect((await f.post(seller, "/blacksmith/enhancement", { equipmentId: bootsId, expectedTargetLevel: 4, expectedGoldCost: "1", expectedDustCost: "1" })).statusCode).toBe(404);
  expect((await f.post(seller, "/blacksmith/recycling/confirm", { equipmentIds: [bootsId], expectedTotalDust: "1" })).statusCode).toBe(404);
  const preview = await f.post(seller, "/blacksmith/recycling/preview", { selection: { kind: "rule", rule: { maxRarity: "legendary", maxMinimumLevel: 100, includeEnhanced: true } } }, null);
  expect(preview.statusCode).toBe(200);
  expect(JSON.stringify(preview.json())).toContain(cap);
  expect(JSON.stringify(preview.json())).not.toContain(bootsId);
  expect((await f.post(seller, "/capital/merchant/sales", { stacks: [], equipmentIds: [bootsId], expectedTotalGold: "6" })).statusCode).toBe(404);
  const catalog = await f.get(seller, "/capital");
  expect(JSON.stringify(catalog.json())).not.toContain(bootsId);
  expect(await holder(bootsId)).toEqual({ account_id: null, custody_listing_id: listing.id });
  const characters = await pool.query("select 1 from game.character_equipment where equipment_id = $1", [bootsId]);
  expect(characters.rows).toEqual([]);
  // A FK composta do banco também impede equipar à força: nenhuma conta casa com a custódia.
  await expect(pool.query("insert into game.character_equipment (account_id, character_id, slot, equipment_id) values ($1, $2, 'feet', $3)", [seller.id, warrior, bootsId]))
    .rejects.toMatchObject({ code: "23503" });

  // "Meus anúncios" projeta a instância como o inventário, com as versões de catálogo e de regras de aprimoramento.
  const [entry] = (await mineOf(seller)).listings;
  expect(entry?.equipment).toMatchObject({
    id: bootsId, available: true, definitionId: "training-boots", definitionVersion: currentInventoryContent.version, rarity: "common",
    enhancementLevel: 3, enhancementRulesVersion: expect.any(String), slot: "feet", minimumLevel: 2,
  });
  expect(entry?.equipment && "modifiers" in entry.equipment ? entry.equipment.modifiers.length : 0).toBeGreaterThan(0);
  await reconcile(seller);
}, 30_000);

test("o mesmo equipamento anunciado duas vezes: uma vence, inclusive em corrida concorrente", async () => {
  const seller = await f.newAccount();
  const [bootsId, other] = await boots(seller, 2);
  if (bootsId === undefined || other === undefined) throw new Error("Botas ausentes.");

  const race = await Promise.all([list(seller, equipmentBody(bootsId, 10)), list(seller, equipmentBody(bootsId, 20))]);
  expect(race.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  const again = await list(seller, equipmentBody(bootsId, 30));
  expect(again.statusCode).toBe(409);
  expect(JSON.stringify(again.json())).toContain("anunciado");
  const count = await pool.query("select count(*)::int as total from game.market_listings where equipment_id = $1", [bootsId]);
  expect(count.rows).toEqual([{ total: 1 }]);
  await created(seller, equipmentBody(other, 15));
  await reconcile(seller);
}, 20_000);

test("anunciar contra equipar: a conta serializa as duas operações e o item termina equipado ou em custódia, nunca nos dois", async () => {
  const seller = await f.newAccount();
  const warrior = await f.newCharacter(seller);
  await f.setLevel(warrior, 2);
  for (let round = 0; round < 4; round += 1) {
    const [bootsId] = await boots(seller);
    if (bootsId === undefined) throw new Error("Botas ausentes.");
    const [equipped, listed] = await Promise.all([f.equip(seller, warrior, "feet", bootsId), list(seller, equipmentBody(bootsId))]);
    const worn = await pool.query("select 1 from game.character_equipment where equipment_id = $1", [bootsId]);
    const where = await holder(bootsId);
    if (listed.statusCode === 201) {
      expect([equipped.statusCode, worn.rows.length, where?.account_id]).toEqual([404, 0, null]);
    } else {
      expect([equipped.statusCode, listed.statusCode, worn.rows.length, where?.account_id]).toEqual([204, 409, 1, seller.id]);
      expect((await f.unequip(seller, warrior, "feet")).statusCode).toBe(204);
    }
    await reconcile(seller);
  }
}, 30_000);

test("cancelar devolve exatamente o restante; o cancelamento duplo concorrente tem um só efeito", async () => {
  const seller = await f.newAccount();
  await f.grant(seller.id, { gold: 10n, stacks: [{ itemId: ore, quantity: 40n }] });
  const listing = await created(seller, stackBody(ore, 25, 3));
  expect(await f.stackOf(seller, ore)).toBe(15n);

  const race = await Promise.all([cancel(seller, listing.id), cancel(seller, listing.id)]);
  expect(race.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
  const winner = marketListing.parse(race.find(({ statusCode }) => statusCode === 200)?.json());
  expect(winner).toMatchObject({ status: "cancelled", expired: false, quantityRemaining: "0", quantityReturned: "25", quantitySold: "0", id: listing.id });
  expect(winner.closedAt).toBe(new Date(epoch).toISOString());
  expect(await f.stackOf(seller, ore)).toBe(40n);
  expect(await f.goldOf(seller)).toBe(10n);

  // Mesma chave em paralelo: as duas respostas são iguais e o efeito é um só.
  const second = await created(seller, stackBody(ore, 5));
  const key = randomUUID();
  const same = await Promise.all([cancel(seller, second.id, key), cancel(seller, second.id, key)]);
  expect(same.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(same[0]?.json()).toEqual(same[1]?.json());
  expect(await f.stackOf(seller, ore)).toBe(40n);
  expect((await cancel(seller, second.id)).statusCode).toBe(409);
  await reconcile(seller);
}, 25_000);

test("cancelar um equipamento o devolve à conta, livre para equipar, e o anúncio encerrado não bloqueia um novo", async () => {
  const seller = await f.newAccount();
  const warrior = await f.newCharacter(seller);
  await f.setLevel(warrior, 2);
  const [bootsId] = await boots(seller);
  if (bootsId === undefined) throw new Error("Botas ausentes.");
  const listing = await created(seller, equipmentBody(bootsId));
  expect(await f.freeIds(seller, "training-boots")).toEqual([]);

  const cancelled = marketListing.parse((await cancel(seller, listing.id)).json());
  expect(cancelled).toMatchObject({ status: "cancelled", quantityRemaining: "0", quantityReturned: "1" });
  expect(await holder(bootsId)).toEqual({ account_id: seller.id, custody_listing_id: null });
  expect(await f.freeIds(seller, "training-boots")).toEqual([bootsId]);
  expect((await f.equip(seller, warrior, "feet", bootsId)).statusCode).toBe(204);
  expect((await f.unequip(seller, warrior, "feet")).statusCode).toBe(204);
  const relisted = await created(seller, equipmentBody(bootsId, 99));
  expect(relisted.id).not.toBe(listing.id);
  await reconcile(seller);
}, 20_000);

test("anunciado e cancelado, o equipamento ainda pode ser reciclado ou vendido ao NPC, e o anúncio encerrado segue legível", async () => {
  const seller = await f.newAccount();
  await f.grant(seller.id, { equipmentGrants: [{ definitionId: "training-boots", rarity: "rare" }, { definitionId: "iron-cap", rarity: "epic" }] });
  const [bootsId] = await f.freeIds(seller, "training-boots");
  const [capId] = await f.freeIds(seller, "iron-cap");
  if (bootsId === undefined || capId === undefined) throw new Error("Equipamentos ausentes.");
  await f.seedEnhancement(bootsId, 2, 3n);

  const bootsListing = await created(seller, equipmentBody(bootsId));
  const capListing = await created(seller, equipmentBody(capId));
  for (const { id } of [bootsListing, capListing]) expect((await cancel(seller, id)).statusCode).toBe(200);

  const recycled = await f.recycle(seller, bootsId);
  expect(recycled.statusCode, recycled.body).toBeLessThan(300);
  const sold = await f.sellToNpc(seller, capId);
  expect(sold.statusCode, sold.body).toBeLessThan(300);
  expect(await holder(bootsId)).toBeUndefined();
  expect(await holder(capId)).toBeUndefined();

  // Os anúncios encerrados não dependem da instância: "meus anúncios" mostra o retrato congelado de quando foram criados.
  const { listings } = await mineOf(seller);
  const byId = new Map(listings.map((entry) => [entry.id, entry]));
  expect(byId.get(bootsListing.id)).toMatchObject({
    status: "cancelled", equipment: { id: bootsId, available: true, definitionId: "training-boots", rarity: "rare", enhancementLevel: 2, enhancementRulesVersion: expect.any(String) },
  });
  expect(byId.get(capListing.id)).toMatchObject({
    status: "cancelled", equipment: { id: capId, available: true, definitionId: "iron-cap", rarity: "epic", enhancementLevel: 0, enhancementRulesVersion: null },
  });
  expect((await cancel(seller, bootsListing.id)).statusCode).toBe(409);
  await f.expectCustodyConsistent(seller.id);
  await f.expectEquipmentHistoryConsistent(seller.id);
  await reconcile(seller);
}, 30_000);

test("outra conta não cancela nem enxerga o anúncio: a resposta é 404 e nada muda", async () => {
  const seller = await f.newAccount();
  const intruder = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 10n }] });
  const [bootsId] = await boots(seller);
  if (bootsId === undefined) throw new Error("Botas ausentes.");
  const stack = await created(seller, stackBody(ore, 10));
  const gear = await created(seller, equipmentBody(bootsId));

  for (const { id } of [stack, gear]) {
    expect((await cancel(intruder, id)).statusCode).toBe(404);
    expect((await mine(intruder)).json()).toMatchObject({ listings: [] });
  }
  expect((await cancel(intruder, await f.newId())).statusCode).toBe(404);
  expect(await operationCount(intruder.id, "market-cancel")).toBe(0);
  expect(await f.stackOf(intruder, ore)).toBe(0n);
  expect((await mineOf(seller)).listings.map(({ status }) => status)).toEqual(["active", "active"]);
  await reconcile(seller, intruder);
}, 20_000);

test("expiração preguiçosa: vencido, o anúncio vira reclaimed no recolhimento e só então libera um novo da mesma pilha", async () => {
  const seller = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 30n }] });
  const [bootsId] = await boots(seller);
  if (bootsId === undefined) throw new Error("Botas ausentes.");
  const stack = await created(seller, stackBody(ore, 20, 5, dayMs));
  const gear = await created(seller, equipmentBody(bootsId, 60, 3 * dayMs));

  // Um instante antes do prazo ainda vale; no instante exato do prazo, expirou (o prazo é exclusivo).
  now = epoch + dayMs - 1;
  expect((await mineOf(seller)).listings.every(({ expired }) => !expired)).toBe(true);
  now = epoch + dayMs;
  const afterOneDay = (await mineOf(seller)).listings;
  expect(afterOneDay.find(({ id }) => id === stack.id)).toMatchObject({ status: "active", expired: true, quantityRemaining: "20" });
  expect(afterOneDay.find(({ id }) => id === gear.id)).toMatchObject({ status: "active", expired: false });
  expect(await f.stackOf(seller, ore)).toBe(10n);

  // D-323 e D-324: o vencido não recolhido continua em custódia e bloqueia um novo anúncio da pilha.
  const blocked = await list(seller, stackBody(ore, 1));
  expect(blocked.statusCode).toBe(409);
  expect(JSON.stringify(blocked.json())).toMatch(/recolha/);

  now = epoch + dayMs + 5_000;
  const reclaimed = marketListing.parse((await cancel(seller, stack.id)).json());
  expect(reclaimed).toMatchObject({ status: "reclaimed", expired: false, quantityRemaining: "0", quantityReturned: "20", closedAt: new Date(now).toISOString() });
  expect(await f.stackOf(seller, ore)).toBe(30n);
  const again = await created(seller, stackBody(ore, 30, 2));
  expect(again.id).not.toBe(stack.id);

  now = epoch + 3 * dayMs;
  expect((await mineOf(seller)).listings.find(({ id }) => id === gear.id)).toMatchObject({ status: "active", expired: true });
  expect(await holder(bootsId)).toEqual({ account_id: null, custody_listing_id: gear.id });
  expect(marketListing.parse((await cancel(seller, gear.id)).json()).status).toBe("reclaimed");
  expect(await holder(bootsId)).toEqual({ account_id: seller.id, custody_listing_id: null });
  expect((await cancel(seller, gear.id)).statusCode).toBe(409);
  await reconcile(seller);
}, 25_000);

test("meus anúncios: abertos primeiro, do mais novo ao mais antigo, paginados por cursor e só da própria conta", async () => {
  const seller = await f.newAccount();
  const other = await f.newAccount();
  await f.grant(seller.id, { stacks: [ore, pelt, tusk, "oak-log", "pine-log"].map((itemId) => ({ itemId, quantity: 10n })) });
  await f.grant(other.id, { stacks: [{ itemId: ore, quantity: 10n }] });
  await created(other, stackBody(ore, 1));
  const ids: string[] = [];
  for (const itemId of [ore, pelt, tusk, "oak-log", "pine-log"]) {
    now += 1_000;
    ids.push((await created(seller, stackBody(itemId, 2, 4))).id);
  }
  // Encerra o segundo e o quarto: eles passam para o fim, também do mais novo ao mais antigo.
  expect((await cancel(seller, ids[1] ?? "")).statusCode).toBe(200);
  expect((await cancel(seller, ids[3] ?? "")).statusCode).toBe(200);
  const expected = [ids[4], ids[2], ids[0], ids[3], ids[1]];

  const all = await mineOf(seller);
  expect(all.listings.map(({ id }) => id)).toEqual(expected);
  expect(all.listings.map(({ status }) => status)).toEqual(["active", "active", "active", "cancelled", "cancelled"]);
  expect(all).toMatchObject({ nextCursor: null, limit: 100 });
  expect(all.listings.every(({ seller: owner }) => owner.username === all.listings[0]?.seller.username)).toBe(true);

  const collected: string[] = [];
  let cursor: string | null = null;
  let pages = 0;
  do {
    const page = await mineOf(seller, `?limit=2${cursor === null ? "" : `&cursor=${cursor}`}`);
    expect(page.limit).toBe(2);
    collected.push(...page.listings.map(({ id }) => id));
    cursor = page.nextCursor;
    pages += 1;
  } while (cursor !== null);
  expect(collected).toEqual(expected);
  expect(pages).toBe(3);
  expect((await mineOf(other)).listings).toHaveLength(1);
  expect((await f.get(seller, "/market/listings/mine")).headers["cache-control"]).toBe("no-store");
  expect((await f.api().inject({ method: "GET", url: "/market/listings/mine" })).statusCode).toBe(401);
  await reconcile(seller, other);
}, 30_000);

test("o banco recusa estados inválidos do mercado: segundo anúncio ativo, instância sem dono ou com dois, quantidades e fechamento", async () => {
  const seller = await f.newAccount();
  await f.grant(seller.id, { stacks: [{ itemId: ore, quantity: 10n }] });
  const [bootsId] = await boots(seller);
  if (bootsId === undefined) throw new Error("Botas ausentes.");
  const stack = await created(seller, stackBody(ore, 4));
  const operation = await pool.query<{ id: string }>(
    "insert into game.economy_operations (account_id, kind, operation_key, fingerprint, reason) values ($1, 'market-list', $2, 'x', 'teste') returning id", [seller.id, randomUUID()]);
  const operationId = operation.rows[0]?.id;

  const insert = (extra: string, values: unknown[]) => pool.query(
    `insert into game.market_listings (seller_account_id, kind, item_id, quantity_listed, quantity_remaining, unit_price_gold, fee_bps, rules_version, created_at, expires_at, open_operation_id${extra})
     values ($1, 'stack', $2, $3, $3, $4, 500, 'v', now(), now() + interval '1 day', $5)`, [seller.id, ...values]);
  // Segundo anúncio ativo da mesma pilha (D-324).
  await expect(insert("", [ore, 1, 1, operationId])).rejects.toMatchObject({ code: "23505" });
  // Preço zero e acumulado acima de bigint.
  await expect(insert("", [pelt, 1, 0, operationId])).rejects.toMatchObject({ code: "23514" });
  await expect(insert("", [pelt, "4611686018427387904", 2, operationId])).rejects.toMatchObject({ code: "23514" });
  // Instância com conta e custódia ao mesmo tempo, ou com nenhuma.
  await expect(pool.query("update game.equipment_instances set custody_listing_id = $2 where id = $1", [bootsId, stack.id])).rejects.toMatchObject({ code: "23514" });
  const created2 = await created(seller, equipmentBody(bootsId));
  await expect(pool.query("update game.equipment_instances set custody_listing_id = null where id = $1", [bootsId])).rejects.toMatchObject({ code: "23514" });
  // Anúncio ativo não fecha sem data e encerrado precisa de data e operação; o restante não passa do anunciado.
  await expect(pool.query("update game.market_listings set status = 'cancelled' where id = $1", [created2.id])).rejects.toMatchObject({ code: "23514" });
  await expect(pool.query("update game.market_listings set quantity_remaining = 5 where id = $1", [stack.id])).rejects.toMatchObject({ code: "23514" });
  await expect(pool.query("update game.market_listings set quantity_remaining = 0 where id = $1", [stack.id])).rejects.toMatchObject({ code: "23514" });
  // Retrato do equipamento: tudo nulo na pilha; no equipamento, obrigatório, e a versão das regras segue o nível (nula em +0).
  await expect(pool.query("update game.market_listings set equipment_rarity = 'rare' where id = $1", [stack.id])).rejects.toMatchObject({ code: "23514" });
  await expect(pool.query("update game.market_listings set equipment_enhancement_level = 0 where id = $1", [stack.id])).rejects.toMatchObject({ code: "23514" });
  for (const column of ["equipment_definition_version", "equipment_rarity", "equipment_enhancement_level"]) {
    await expect(pool.query(`update game.market_listings set ${column} = null where id = $1`, [created2.id])).rejects.toMatchObject({ code: "23514" });
  }
  await expect(pool.query("update game.market_listings set equipment_enhancement_rules_version = 'v' where id = $1", [created2.id])).rejects.toMatchObject({ code: "23514" });
  await expect(pool.query("update game.market_listings set equipment_enhancement_level = 3 where id = $1", [created2.id])).rejects.toMatchObject({ code: "23514" });
  await expect(pool.query("update game.market_listings set equipment_enhancement_level = 11, equipment_enhancement_rules_version = 'v' where id = $1", [created2.id])).rejects.toMatchObject({ code: "23514" });
  // Compra: total = taxa + líquido.
  await expect(pool.query(
    `insert into game.market_trades (listing_id, buyer_account_id, seller_account_id, quantity, unit_price_gold, total_gold, fee_gold, net_gold, buyer_operation_id, seller_operation_id, created_at)
     values ($1, $2, $3, 1, 5, 5, 1, 1, $4, $4, now())`, [stack.id, seller.id, seller.id, operationId])).rejects.toMatchObject({ code: "23514" });
  await pool.query("delete from game.economy_operations where id = $1", [operationId]);
  await reconcile(seller);
}, 20_000);
