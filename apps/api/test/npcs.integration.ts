import { randomUUID } from "node:crypto";
import {
  activity as activityDto, capitalCatalog, merchantPurchaseQuantityLimit, merchantPurchaseResult, merchantSaleResult, professionCatalog,
  recipePurchaseResult,
} from "@medieval-rpg/contracts";
import {
  currentInventoryContent, enhancementDustItemId, regionTwoNpcCatalog as npcCatalog, regionTwoProfessionsContent as npcProfessionsContent,
} from "@medieval-rpg/game-content";
import { professionExperienceForLevel } from "@medieval-rpg/game-engine";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import {
  craftingRunner, gatheringRunner, npcCraftingRunner, npcGatheringRunner, regionTwoCraftingRunner, regionTwoGatheringRunner,
} from "../src/activities/profession-runner.js";
import { createApp } from "../src/app.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 3);
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
const { api } = f;
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

const dust = enhancementDustItemId;
const merchantUrl = "/capital/merchant";

/** Total de uma compra do Mercador pelo catálogo; um valor qualquer para o que ele não vende (a compra é recusada antes). */
function purchaseTotal(itemId: string, quantity: number): string {
  const price = npcCatalog.merchant.sells.find((entry) => entry.itemId === itemId)?.priceGold ?? 1n;
  return (price * BigInt(Number.isInteger(quantity) && quantity > 0 ? quantity : 1)).toString();
}

/** Compra com o total que o jogador viu; `expectedTotalGold` sobrescreve para provar o preço desatualizado. */
const buy = (owner: Owner, itemId: string, quantity: number, key?: string | null, expectedTotalGold: string = purchaseTotal(itemId, quantity)) =>
  f.post(owner, `${merchantUrl}/purchases`, { itemId, quantity, expectedTotalGold }, key);
/** Venda: `expectedTotalGold` padrão é zero, que só vale para pedidos recusados antes de o total ser conferido. */
const sell = (owner: Owner, body: object, key?: string | null) => f.post(owner, `${merchantUrl}/sales`, { expectedTotalGold: "0", ...body }, key);
function offerPrice(recipeId: string): string {
  return (npcCatalog.recipeVendor.offers.find((offer) => offer.recipeId === recipeId)?.priceGold ?? 1n).toString();
}
const buyRecipe = (owner: Owner, recipeId: string, key?: string | null, expectedPriceGold: string = offerPrice(recipeId)) =>
  f.post(owner, "/capital/recipe-vendor/purchases", { recipeId, expectedPriceGold }, key);

async function catalogOf(owner: Owner) {
  const response = await f.get(owner, "/capital");
  expect(response.statusCode).toBe(200);
  return capitalCatalog.parse(response.json());
}

async function operationCount(accountId: string, kind: string) {
  const { rows } = await pool.query<{ total: number }>(
    "select count(*)::int as total from game.economy_operations where account_id = $1 and kind = $2", [accountId, kind]);
  return rows[0]?.total ?? 0;
}

async function recipeRows(accountId: string) {
  const { rows } = await pool.query<{ recipe_id: string; source: string; character_id: string | null; content_version: string }>(
    "select recipe_id, source, character_id, content_version from game.account_recipes where account_id = $1 order by recipe_id", [accountId]);
  return rows;
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [gatheringRunner, craftingRunner, npcGatheringRunner, npcCraftingRunner, regionTwoGatheringRunner, regionTwoCraftingRunner], now: () => now });
  await app.init();
}, 10_000);

beforeEach(() => {
  now = epoch;
});

afterAll(async () => {
  try { await app?.close(); } finally { await pool.end(); }
});

test("o catálogo da Capital lista preços fixos, o valor de cada equipamento livre e as receitas com o estado da conta", async () => {
  const owner = await f.newAccount();
  expect((await api().inject({ method: "GET", url: "/capital" })).statusCode).toBe(401);
  await f.newCharacter(owner, "warrior", 1);
  await f.grant(owner.id, { gold: 250n, equipmentGrants: [
    "training-boots", { definitionId: "iron-cap", rarity: "uncommon" }, { definitionId: "iron-axe", rarity: "rare" },
    { definitionId: "tuskbreaker-axe", rarity: "legendary" }, "training-boots",
  ] });
  const [enhanced, plain] = await f.freeIds(owner, "training-boots");
  if (enhanced === undefined || plain === undefined) throw new Error("Botas ausentes.");
  await f.seedEnhancement(enhanced, 4, 20n);

  const response = await f.get(owner, "/capital");
  expect(response.headers["cache-control"]).toBe("no-store");
  const catalog = capitalCatalog.parse(response.json());
  expect(catalog).toMatchObject({ version: npcCatalog.version, gold: "250", merchant: { maxPurchaseQuantity: merchantPurchaseQuantityLimit } });
  expect(catalog.merchant.sells).toEqual(npcCatalog.merchant.sells.map(({ itemId, priceGold }) => ({ itemId, priceGold: priceGold.toString() })));
  expect(catalog.merchant.stackPurchases).toEqual(npcCatalog.merchant.stackPurchases.map(({ itemId, priceGold }) => ({ itemId, priceGold: priceGold.toString() })));
  // O pó de aprimoramento nunca é vendido nem comprado (D-315).
  for (const entry of [...catalog.merchant.sells, ...catalog.merchant.stackPurchases]) expect(entry.itemId).not.toBe(dust);

  // O preço vem da raridade e do patamar; o aprimoramento não conta e o equipado (a espada inicial) não entra.
  const prices = new Map(catalog.merchant.equipmentPurchases.map((entry) => [entry.definitionId + (entry.equipmentId === enhanced ? "+" : ""), entry]));
  expect(catalog.merchant.equipmentPurchases).toHaveLength(5);
  expect(prices.get("training-boots+")).toMatchObject({ rarity: "common", enhancementLevel: 4, priceGold: "6" });
  expect(prices.get("training-boots")).toMatchObject({ equipmentId: plain, enhancementLevel: 0, priceGold: "6" });
  expect(prices.get("iron-cap")).toMatchObject({ priceGold: "15" });
  expect(prices.get("iron-axe")).toMatchObject({ priceGold: "120" });
  expect(prices.get("tuskbreaker-axe")).toMatchObject({ priceGold: "1500" });
  expect(catalog.merchant.equipmentPurchases.every(({ definitionId }) => definitionId !== "training-sword")).toBe(true);

  expect(catalog.recipeVendor.offers.map(({ recipeId }) => recipeId).sort()).toEqual(["forge-chainmail-leggings", "forge-iron-cap", "sew-leather-trousers", "sew-linen-hood"]);
  expect(catalog.recipeVendor.offers.find(({ recipeId }) => recipeId === "forge-iron-cap"))
    .toEqual({ recipeId: "forge-iron-cap", professionId: "blacksmithing", minimumLevel: 4, priceGold: "100", known: false, available: true });
  expect(catalog.recipeVendor.offers.every(({ known, available }) => !known && available)).toBe(true);
}, 15_000);

test("comprar do Mercador debita o ouro e credita o estoque uma vez, com saldo exato em BigInt e sem efeitos na recusa", async () => {
  const owner = await f.newAccount();
  const large = 9_007_199_254_740_993n;
  await f.grant(owner.id, { gold: large });

  const key = randomUUID();
  const first = await buy(owner, "copper-ore", 10, key);
  expect(first.statusCode).toBe(200);
  expect(merchantPurchaseResult.parse(first.json())).toEqual({ itemId: "copper-ore", quantity: 10, totalGold: "40", gold: (large - 40n).toString() });
  expect(await f.stackOf(owner, "copper-ore")).toBe(10n);
  expect(await f.goldOf(owner)).toBe(large - 40n);

  // A repetição devolve o mesmo resultado, sem novo débito; a chave com outro corpo é recusada.
  const repeated = await buy(owner, "copper-ore", 10, key);
  expect(repeated.statusCode).toBe(200);
  expect(repeated.json()).toEqual(first.json());
  expect(await f.goldOf(owner)).toBe(large - 40n);
  // O total que o jogador viu precisa ser o de agora: qualquer diferença recusa sem efeito, e a chave com outro total é outra intenção.
  for (const stale of ["39", "41", "0", "4"]) {
    const refused = await buy(owner, "pine-log", 10, randomUUID(), stale);
    expect([stale, refused.statusCode]).toEqual([stale, 409]);
    expect(refused.json()).toMatchObject({ message: "O preço mudou; confira a operação novamente." });
  }
  expect(await f.stackOf(owner, "pine-log")).toBe(0n);
  expect(await f.goldOf(owner)).toBe(large - 40n);
  expect((await buy(owner, "copper-ore", 10, key, "41")).statusCode).toBe(409);
  expect((await buy(owner, "copper-ore", 11, key)).statusCode).toBe(409);
  expect((await buy(owner, "pine-log", 10, key)).statusCode).toBe(409);
  expect(await f.stackOf(owner, "copper-ore")).toBe(10n);

  const potions = await buy(owner, "minor-health-potion", merchantPurchaseQuantityLimit);
  expect(potions.statusCode).toBe(200);
  expect(await f.stackOf(owner, "minor-health-potion")).toBe(BigInt(merchantPurchaseQuantityLimit));
  expect(await f.goldOf(owner)).toBe(large - 40n - 8n * BigInt(merchantPurchaseQuantityLimit));

  // O que o Mercador não vende, o limite de quantidade e as entradas inválidas.
  const before = await f.goldOf(owner);
  for (const itemId of [dust, "iron-ore", "training-material", "inexistente"]) expect((await buy(owner, itemId, 1)).statusCode).toBe(404);
  for (const quantity of [0, -1, merchantPurchaseQuantityLimit + 1, 1.5]) expect((await buy(owner, "copper-ore", quantity)).statusCode).toBe(400);
  expect((await f.post(owner, `${merchantUrl}/purchases`, { itemId: "copper-ore", quantity: "5", expectedTotalGold: "20" })).statusCode).toBe(400);
  expect((await f.post(owner, `${merchantUrl}/purchases`, { itemId: "copper-ore", quantity: 1, expectedTotalGold: "4", price: 0 })).statusCode).toBe(400);
  // O total esperado é obrigatório e canônico.
  expect((await f.post(owner, `${merchantUrl}/purchases`, { itemId: "copper-ore", quantity: 1 })).statusCode).toBe(400);
  for (const expectedTotalGold of ["04", "-4", "4.0", "", 4, null]) {
    expect([expectedTotalGold, (await f.post(owner, `${merchantUrl}/purchases`, { itemId: "copper-ore", quantity: 1, expectedTotalGold })).statusCode])
      .toEqual([expectedTotalGold, 400]);
  }
  expect((await buy(owner, "copper-ore", 1, null)).statusCode).toBe(400);
  expect((await buy(owner, "copper-ore", 1, "não-é-uuid")).statusCode).toBe(400);
  expect(await f.goldOf(owner)).toBe(before);
  expect(await f.stackOf(owner, dust)).toBe(0n);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15_000);

test("a compra sem ouro suficiente recusa sem efeito e compras simultâneas nunca gastam o mesmo ouro duas vezes", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { gold: 39n });
  const poor = await buy(owner, "copper-ore", 10);
  expect(poor.statusCode).toBe(409);
  expect(poor.json()).toMatchObject({ message: "Ouro insuficiente." });
  expect(await f.goldOf(owner)).toBe(39n);
  expect(await f.stackOf(owner, "copper-ore")).toBe(0n);
  expect(await operationCount(owner.id, "npc-buy")).toBe(0);

  await f.grant(owner.id, { gold: 1n });
  const race = await Promise.all([buy(owner, "copper-ore", 10), buy(owner, "copper-ore", 10)]);
  expect(race.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
  expect(await f.goldOf(owner)).toBe(0n);
  expect(await f.stackOf(owner, "copper-ore")).toBe(10n);

  // A mesma chave ao mesmo tempo é uma só operação.
  await f.grant(owner.id, { gold: 100n });
  const key = randomUUID();
  const twins = await Promise.all([buy(owner, "pine-log", 5, key), buy(owner, "pine-log", 5, key)]);
  expect(twins.map(({ statusCode }) => statusCode)).toEqual([200, 200]);
  expect(twins[0]?.json()).toEqual(twins[1]?.json());
  expect(await f.goldOf(owner)).toBe(80n);
  expect(await f.stackOf(owner, "pine-log")).toBe(5n);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15_000);

test("vender ao Mercador paga o preço fixo por material e por equipamento, recusa equipado e o pó, e é atômico", async () => {
  const owner = await f.newAccount();
  const other = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  await f.setLevel(warrior, 3);
  await f.grant(owner.id, {
    stacks: [{ itemId: "copper-ore", quantity: 20n }, { itemId: "iron-ingot", quantity: 5n }, { itemId: dust, quantity: 9n }],
    equipmentGrants: ["training-boots", "training-boots", "training-boots", { definitionId: "iron-axe", rarity: "rare" }],
  });
  await f.grant(other.id, { equipmentGrants: ["training-boots"] });
  const [boots, enhanced, worn] = await f.freeIds(owner, "training-boots");
  const [axe] = await f.freeIds(owner, "iron-axe");
  const [foreign] = await f.freeIds(other, "training-boots");
  const sword = (await f.inventoryOf(owner)).equipment.find(({ definitionId }) => definitionId === "training-sword")?.id;
  if (boots === undefined || enhanced === undefined || worn === undefined || axe === undefined || foreign === undefined || sword === undefined) {
    throw new Error("Equipamentos ausentes.");
  }
  expect((await f.equip(owner, warrior, "feet", worn)).statusCode).toBe(204);
  await f.seedEnhancement(enhanced, 3, 7n);
  const untouched = async () => {
    const stock = await f.inventoryOf(owner);
    expect(stock.equipment).toHaveLength(5);
    expect(await f.goldOf(owner)).toBe(0n);
    expect(await f.stackOf(owner, "copper-ore")).toBe(20n);
    expect(await operationCount(owner.id, "npc-sell")).toBe(0);
  };

  // Recusas: nada é vendido, nem o que seria válido no mesmo lote.
  const refusals: [string, object, number][] = [
    ["equipado", { equipmentIds: [boots, worn] }, 409],
    ["espada inicial equipada", { equipmentIds: [sword] }, 409],
    ["pó", { stacks: [{ itemId: dust, quantity: "1" }] }, 404],
    ["item que o Mercador não compra", { stacks: [{ itemId: "training-material", quantity: "1" }] }, 404],
    ["estoque insuficiente", { stacks: [{ itemId: "copper-ore", quantity: "21" }], equipmentIds: [boots] }, 409],
    ["equipamento de outra conta", { equipmentIds: [boots, foreign] }, 404],
    ["equipamento inexistente", { equipmentIds: [await f.newId()] }, 404],
    ["lote vazio", {}, 400],
    ["listas vazias", { stacks: [], equipmentIds: [] }, 400],
    ["quantidade zero", { stacks: [{ itemId: "copper-ore", quantity: "0" }] }, 400],
    ["quantidade acima do limite", { stacks: [{ itemId: "copper-ore", quantity: "9223372036854775808" }] }, 400],
    ["quantidade decimal", { stacks: [{ itemId: "copper-ore", quantity: "1.5" }] }, 400],
    ["pilha repetida", { stacks: [{ itemId: "copper-ore", quantity: "1" }, { itemId: "copper-ore", quantity: "2" }] }, 400],
    ["IDs repetidos", { equipmentIds: [boots, boots] }, 400],
    ["campo extra", { equipmentIds: [boots], price: 9 }, 400],
  ];
  for (const [name, body, status] of refusals) expect([name, (await sell(owner, body)).statusCode]).toEqual([name, status]);
  expect((await sell(owner, { equipmentIds: [boots] }, null)).statusCode).toBe(400);
  await untouched();

  // O equipamento aprimorado paga o mesmo que o comum: o investimento não volta (D-317).
  const key = randomUUID();
  // 15 × 1 + 2 × 15 + Raro do patamar 2 (40 × 3) + dois Comuns do patamar 1 (6 cada).
  const total = 15n + 30n + 120n + 12n;
  const body = {
    stacks: [{ itemId: "iron-ingot", quantity: "2" }, { itemId: "copper-ore", quantity: "15" }], equipmentIds: [axe, enhanced, boots],
    expectedTotalGold: total.toString(),
  };
  // O total que o jogador viu precisa ser o de agora: qualquer diferença recusa o lote inteiro, sem efeito, e a chave não é gasta.
  for (const stale of [(total - 1n).toString(), (total + 1n).toString(), "0"]) {
    const refused = await sell(owner, { ...body, expectedTotalGold: stale }, key);
    expect([stale, refused.statusCode]).toEqual([stale, 409]);
    expect(refused.json()).toMatchObject({ message: "O preço mudou; confira a operação novamente." });
  }
  await untouched();
  expect((await f.post(owner, `${merchantUrl}/sales`, { stacks: body.stacks, equipmentIds: body.equipmentIds })).statusCode).toBe(400);
  for (const expectedTotalGold of ["0150", "-1", 177, null]) {
    expect((await f.post(owner, `${merchantUrl}/sales`, { ...body, expectedTotalGold })).statusCode).toBe(400);
  }
  const sold = await sell(owner, body, key);
  expect(sold.statusCode).toBe(200);
  expect(merchantSaleResult.parse(sold.json())).toEqual({
    stacks: [{ itemId: "copper-ore", quantity: "15" }, { itemId: "iron-ingot", quantity: "2" }],
    equipmentIds: [axe, enhanced, boots].sort(), totalGold: total.toString(), gold: total.toString(),
  });
  expect(await f.goldOf(owner)).toBe(total);
  expect(await f.stackOf(owner, "copper-ore")).toBe(5n);
  expect(await f.stackOf(owner, "iron-ingot")).toBe(3n);
  expect(await f.stackOf(owner, dust)).toBe(9n);
  expect((await f.inventoryOf(owner)).equipment.map(({ id }) => id).sort()).toEqual([sword, worn].sort());

  const tombstones = await pool.query(`select equipment_id, reason, enhancement_level, gold_received::text as gold from game.equipment_destructions
    where account_id = $1 order by equipment_id`, [owner.id]);
  expect(tombstones.rows).toEqual([axe, enhanced, boots].sort().map((equipmentId) => ({
    equipment_id: equipmentId, reason: "npc-sale", enhancement_level: equipmentId === enhanced ? 3 : 0,
    gold: equipmentId === axe ? "120" : "6",
  })));
  const movements = await pool.query(`select m.kind from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id
    where o.account_id = $1 and o.kind = 'npc-sell'`, [owner.id]);
  expect(movements.rows.filter(({ kind }) => kind === "destroy")).toHaveLength(3);
  expect(movements.rows.filter(({ kind }) => kind === "stack")).toHaveLength(2);

  // A repetição não paga de novo; a mesma chave com outro lote é recusada.
  const repeated = await sell(owner, { ...body, equipmentIds: [boots, axe, enhanced] }, key);
  expect(repeated.statusCode).toBe(200);
  expect(repeated.json()).toEqual(sold.json());
  expect(await f.goldOf(owner)).toBe(total);
  expect((await sell(owner, { stacks: [{ itemId: "copper-ore", quantity: "1" }], expectedTotalGold: "1" }, key)).statusCode).toBe(409);
  await f.expectLedgerMatchesBalances(owner.id);
  await f.expectLedgerMatchesBalances(other.id);
}, 30_000);

test("vendas simultâneas do mesmo equipamento ou do mesmo estoque pagam uma vez e nunca deixam estoque negativo", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { stacks: [{ itemId: "copper-ore", quantity: 5n }], equipmentGrants: ["training-boots"] });
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");

  const items = await Promise.all([
    sell(owner, { equipmentIds: [boots], expectedTotalGold: "6" }), sell(owner, { equipmentIds: [boots], expectedTotalGold: "6" }),
  ]);
  expect(items.map(({ statusCode }) => statusCode).sort()).toEqual([200, 404]);
  expect(await f.goldOf(owner)).toBe(6n);

  const stacks = await Promise.all([
    sell(owner, { stacks: [{ itemId: "copper-ore", quantity: "5" }], expectedTotalGold: "5" }),
    sell(owner, { stacks: [{ itemId: "copper-ore", quantity: "5" }], expectedTotalGold: "5" }),
  ]);
  expect(stacks.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
  expect(await f.stackOf(owner, "copper-ore")).toBe(0n);
  expect(await f.goldOf(owner)).toBe(11n);

  // Comprar e vender o mesmo item nunca rende lucro: o Mercador compra abaixo do que vende.
  await f.grant(owner.id, { gold: 89n });
  expect((await buy(owner, "pine-log", 25)).statusCode).toBe(200);
  expect((await sell(owner, { stacks: [{ itemId: "pine-log", quantity: "25" }], expectedTotalGold: "25" })).statusCode).toBe(200);
  expect(await f.goldOf(owner)).toBe(100n - 25n * 4n + 25n * 1n);
  await f.expectLedgerMatchesBalances(owner.id);
}, 20_000);

test("a receita de NPC só é conhecida após a compra, a recompra é recusada e fabricar continua exigindo o nível", async () => {
  const owner = await f.newAccount();
  const smith = await f.newCharacter(owner, "warrior", 1);
  const novice = await f.newCharacter(owner, "mage", 2);
  const recipe = "forge-iron-cap";
  const queue = [{ recipeId: recipe, quantity: 1 }];
  const craft = (characterId: string) => f.post(owner, "/professions/crafting", { characterId, queue });
  const levelFour = professionExperienceForLevel(4, npcProfessionsContent.experienceCurve);
  await pool.query("insert into game.character_professions (character_id, profession_id, experience) values ($1, 'blacksmithing', $2)", [smith, levelFour.toString()]);
  await f.grant(owner.id, { stacks: [{ itemId: "iron-ingot", quantity: 6n }] });

  const professions = async () => professionCatalog.parse((await f.get(owner, "/professions")).json());
  const listed = async () => (await professions()).recipes.find(({ id }) => id === recipe);
  expect((await professions()).version).toBe(npcProfessionsContent.version);
  expect(await listed()).toMatchObject({ unlock: { kind: "npc" }, known: false, minimumLevel: 4 });
  expect((await craft(smith)).statusCode).toBe(409);
  expect((await craft(smith)).json()).toMatchObject({ message: "Receita desconhecida pela conta." });

  // Sem ouro suficiente, a compra recusa sem deixar nada.
  await f.grant(owner.id, { gold: 99n });
  const poor = await buyRecipe(owner, recipe);
  expect(poor.statusCode).toBe(409);
  expect(poor.json()).toMatchObject({ message: "Ouro insuficiente." });
  expect(await recipeRows(owner.id)).toEqual([]);
  expect(await f.goldOf(owner)).toBe(99n);

  await f.grant(owner.id, { gold: 1n });
  // O preço que o jogador viu precisa ser o de agora: qualquer diferença recusa sem efeito e sem gastar a chave.
  const key = randomUUID();
  for (const stale of ["99", "101", "0"]) {
    const refused = await buyRecipe(owner, recipe, key, stale);
    expect([stale, refused.statusCode]).toEqual([stale, 409]);
    expect(refused.json()).toMatchObject({ message: "O preço mudou; confira a operação novamente." });
  }
  expect((await f.post(owner, "/capital/recipe-vendor/purchases", { recipeId: recipe }, key)).statusCode).toBe(400);
  for (const expectedPriceGold of ["0100", "-100", "100.0", 100, null]) {
    expect((await f.post(owner, "/capital/recipe-vendor/purchases", { recipeId: recipe, expectedPriceGold }, key)).statusCode).toBe(400);
  }
  expect(await recipeRows(owner.id)).toEqual([]);
  expect(await f.goldOf(owner)).toBe(100n);
  expect(await operationCount(owner.id, "recipe-purchase")).toBe(0);
  const bought = await buyRecipe(owner, recipe, key);
  expect(bought.statusCode).toBe(200);
  expect(recipePurchaseResult.parse(bought.json())).toEqual({ recipeId: recipe, priceGold: "100", gold: "0" });
  expect(await recipeRows(owner.id)).toEqual([{ recipe_id: recipe, source: "npc", character_id: null, content_version: npcProfessionsContent.version }]);
  expect(await f.goldOf(owner)).toBe(0n);
  expect((await buyRecipe(owner, recipe, key)).json()).toEqual(bought.json());
  expect(await f.goldOf(owner)).toBe(0n);
  // A mesma chave com outro preço esperado é outra intenção.
  expect((await buyRecipe(owner, recipe, key, "99")).statusCode).toBe(409);
  expect(await operationCount(owner.id, "recipe-purchase")).toBe(1);
  expect((await buyRecipe(owner, "forge-chainmail-leggings", key)).statusCode).toBe(409);

  // Recompra com outra chave: recusada mesmo com ouro de sobra, sem débito.
  await f.grant(owner.id, { gold: 200n });
  const again = await buyRecipe(owner, recipe);
  expect(again.statusCode).toBe(409);
  expect(again.json()).toMatchObject({ message: "A conta já conhece esta receita." });
  expect(await f.goldOf(owner)).toBe(200n);
  expect(await recipeRows(owner.id)).toHaveLength(1);

  expect(await listed()).toMatchObject({ unlock: { kind: "npc" }, known: true });
  expect((await catalogOf(owner)).recipeVendor.offers.find(({ recipeId }) => recipeId === recipe)).toMatchObject({ known: true, available: true });

  // A conta conhece a receita, mas só quem tem o nível fabrica (o do fabricante, não o da conta).
  const unskilled = await craft(novice);
  expect(unskilled.statusCode).toBe(409);
  expect(unskilled.json()).toMatchObject({ message: expect.stringContaining("Nível profissional") });
  const started = await craft(smith);
  expect(started.statusCode).toBe(201);
  now += 61_000;
  const done = await f.get(owner, `/activities/${activityDto.parse(started.json()).id}`);
  expect(activityDto.parse(done.json()).finishedAt).not.toBeNull();
  expect((await f.inventoryOf(owner)).equipment.find(({ definitionId }) => definitionId === "iron-cap")).toMatchObject({ rarity: "uncommon" });
  await f.expectLedgerMatchesBalances(owner.id);
}, 30_000);

test("ofertas e receitas desconhecidas, compras simultâneas e a falta de conteúdo de profissões não debitam ouro", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { gold: 250n });
  expect((await buyRecipe(owner, "cast-copper-ring")).statusCode).toBe(404);
  expect((await buyRecipe(owner, "inexistente")).statusCode).toBe(404);
  expect((await f.post(owner, "/capital/recipe-vendor/purchases", { recipeId: "forge-iron-cap", extra: 1 })).statusCode).toBe(400);
  expect((await f.post(owner, "/capital/recipe-vendor/purchases", {})).statusCode).toBe(400);
  expect((await buyRecipe(owner, "forge-iron-cap", null)).statusCode).toBe(400);
  expect(await f.goldOf(owner)).toBe(250n);

  // Duas compras da mesma receita ao mesmo tempo, com ouro para as duas: uma vence e o ouro sai uma vez.
  const race = await Promise.all([buyRecipe(owner, "forge-iron-cap"), buyRecipe(owner, "forge-iron-cap")]);
  expect(race.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
  expect(await f.goldOf(owner)).toBe(150n);

  // Receitas diferentes com ouro para uma só: o saldo nunca fica negativo.
  const buyers = await f.newAccount();
  await f.grant(buyers.id, { gold: 160n });
  const split = await Promise.all([buyRecipe(buyers, "forge-chainmail-leggings"), buyRecipe(buyers, "forge-iron-cap")]);
  expect(split.map(({ statusCode }) => statusCode).sort()).toEqual([200, 409]);
  expect([10n, 60n]).toContain(await f.goldOf(buyers));
  expect(await recipeRows(buyers.id)).toHaveLength(1);

  // Uma API cujo conteúdo de profissões em uso não inclui as receitas de NPC não as vende.
  const legacy = await createApp(url, { runners: [gatheringRunner, craftingRunner], now: () => now });
  await legacy.init();
  try {
    const catalog = capitalCatalog.parse((await legacy.inject({ method: "GET", url: "/capital", headers: owner.headers })).json());
    expect(catalog.recipeVendor.offers.map(({ available }) => available)).toEqual([false, false, false, false]);
    const refused = await legacy.inject({
      method: "POST", url: "/capital/recipe-vendor/purchases", payload: { recipeId: "sew-linen-hood", expectedPriceGold: offerPrice("sew-linen-hood") },
      headers: { ...owner.headers, "idempotency-key": randomUUID() },
    });
    expect(refused.statusCode).toBe(409);
    expect(refused.json()).toMatchObject({ message: expect.stringContaining("não está disponível") });
  } finally {
    await legacy.close();
  }
  expect(await f.goldOf(owner)).toBe(150n);
  expect(await operationCount(owner.id, "recipe-purchase")).toBe(1);
  await f.expectLedgerMatchesBalances(owner.id);
  await f.expectLedgerMatchesBalances(buyers.id);
}, 30_000);

test("uma conta com dezenas de milhares de instâncias não estoura o limite de parâmetros do PostgreSQL no catálogo nem na prévia por regra", async () => {
  // O protocolo aceita até 65.535 parâmetros por consulta: os equipados saem da conta, não de uma lista com todos os IDs.
  const owner = await f.newAccount();
  const total = 66_000;
  await f.newCharacter(owner, "warrior", 1);
  await pool.query(
    `insert into game.equipment_instances (account_id, definition_id, definition_version)
     select $1, 'training-boots', $2 from generate_series(1, $3)`, [owner.id, currentInventoryContent.version, total]);
  try {
    const catalog = await f.get(owner, "/capital");
    expect(catalog.statusCode).toBe(200);
    const { equipmentPurchases } = catalog.json().merchant as { equipmentPurchases: { definitionId: string }[] };
    // A espada inicial equipada não entra; as demais instâncias, sim.
    expect(equipmentPurchases).toHaveLength(total);
    expect(equipmentPurchases.every(({ definitionId }) => definitionId === "training-boots")).toBe(true);

    const preview = await f.post(owner, "/blacksmith/recycling/preview",
      { selection: { kind: "rule", rule: { maxRarity: "common", maxMinimumLevel: 5, includeEnhanced: false } } }, null);
    expect(preview.statusCode).toBe(200);
    expect(preview.json()).toMatchObject({ truncated: true, batchLimit: 100 });
    expect(preview.json().items).toHaveLength(100);
    const sword = (await f.inventoryOf(owner)).equipment.find(({ equipped }) => equipped !== null)?.id;
    expect(preview.json().items.some(({ equipmentId }: { equipmentId: string }) => equipmentId === sword)).toBe(false);
  } finally {
    await pool.query("delete from game.equipment_instances where account_id = $1 and definition_id = 'training-boots'", [owner.id]);
  }
}, 90_000);
