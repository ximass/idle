import { randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { createApp } from "../src/app.js";
import { DatabaseService } from "../src/db/database.service.js";
import { applyAssetChanges } from "../src/economy/asset-changes.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const databaseUrl = testDatabaseUrl();
const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2_000 });
const identity = z.object({ id: z.uuidv7() });
const inventory = z.object({
  gold: z.string(),
  stacks: z.array(z.object({ itemId: z.string(), quantity: z.string() })),
  equipment: z.array(identity.extend({
    definitionId: z.string(), definitionVersion: z.string(),
    equipped: z.object({ characterId: z.uuidv7(), slot: z.string() }).nullable(),
  })),
});
type Inventory = z.infer<typeof inventory>;
let app: Awaited<ReturnType<typeof createApp>> | undefined;

function api() {
  if (app === undefined) throw new Error("API de teste indisponível.");
  return app;
}

async function createAccount() {
  const payload = { email: `${randomUUID()}@example.test`, password: randomBytes(18).toString("base64url") };
  const register = await api().inject({ method: "POST", url: "/auth/register", payload });
  expect(register.statusCode).toBe(201);
  const { id } = identity.parse(register.json());
  const login = await api().inject({ method: "POST", url: "/auth/login", payload });
  expect(login.statusCode).toBe(200);
  const { accessToken } = z.object({ accessToken: z.string() }).parse(login.json());
  return { id, headers: { authorization: `Bearer ${accessToken}` } };
}

type Account = Awaited<ReturnType<typeof createAccount>>;

async function createCharacter(account: Account, classId: string, slot: number) {
  const result = await api().inject({
    method: "POST", url: "/characters", headers: account.headers, payload: { name: "Referência", classId, slot },
  });
  expect(result.statusCode).toBe(201);
  return identity.parse(result.json()).id;
}

async function readInventory({ headers }: Account) {
  const result = await api().inject({ method: "GET", url: "/inventory", headers });
  expect(result.statusCode).toBe(200);
  return inventory.parse(result.json());
}

function equipmentId(stock: Inventory, definitionId: string) {
  const item = stock.equipment.find((equipment) => equipment.definitionId === definitionId);
  return identity.parse(item).id;
}

function equip(account: Account, characterId: string, slot: string, equipmentId: string | null, key: string = randomUUID()) {
  return api().inject({
    url: `/characters/${characterId}/equipment/${slot}`,
    headers: { ...account.headers, "idempotency-key": key },
    ...(equipmentId === null ? { method: "DELETE" } : { method: "PUT", payload: { equipmentId } }),
  });
}

async function operationKey() {
  const { rows } = await pool.query("select uuidv7() as id");
  return identity.parse(rows[0]).id;
}

function changeAssets(account: Account, input: Parameters<typeof applyAssetChanges>[2]) {
  return api().get(DatabaseService).db.transaction((tx) => applyAssetChanges(tx, account.id, input));
}

const emptyInventory = { gold: "0", stacks: [], equipment: [] };

beforeAll(async () => {
  await migrateTestDatabase(databaseUrl);
  app = await createApp(databaseUrl);
  await app.init();
}, 10_000);

afterAll(async () => {
  try {
    await app?.close();
  } finally {
    await pool.end();
  }
});

test("grava ouro, pilhas e instâncias uma vez por operação e preserva a precisão e a propriedade", async () => {
  const owner = await createAccount();
  const other = await createAccount();
  expect((await api().inject({ method: "GET", url: "/inventory" })).statusCode).toBe(401);
  expect(await readInventory(owner)).toEqual(emptyInventory);

  const largeQuantity = 9_007_199_254_740_993n;
  const input = {
    operationKey: await operationKey(), reason: "test-reward", gold: largeQuantity,
    stacks: [{ itemId: "training-material", quantity: largeQuantity }],
    equipmentGrants: ["training-boots", "training-sword", "training-boots"],
  };
  const results = await Promise.all([
    changeAssets(owner, input),
    changeAssets(owner, { ...input, equipmentGrants: input.equipmentGrants.toSorted() }),
  ]);
  expect(results.map(({ repeated }) => repeated).sort()).toEqual([false, true]);
  expect(new Set(results.map(({ id }) => id)).size).toBe(1);
  await expect(changeAssets(owner, { ...input, gold: 1n })).rejects.toMatchObject({ status: 409 });

  const stock = await readInventory(owner);
  expect(stock.gold).toBe(largeQuantity.toString());
  expect(stock.stacks).toEqual([{ itemId: "training-material", quantity: largeQuantity.toString() }]);
  expect(stock.equipment.map(({ definitionId }) => definitionId).sort())
    .toEqual(["training-boots", "training-boots", "training-sword"]);
  expect(stock.equipment.every(({ equipped }) => equipped === null)).toBe(true);
  expect(new Set(stock.equipment.map(({ id }) => id)).size).toBe(3);
  expect(await readInventory(other)).toEqual(emptyInventory);

  const id = results[0]?.id;
  expect((await pool.query(`select amount, balance_after from game.wallet_transactions where operation_id = $1`, [id])).rows)
    .toEqual([{ amount: largeQuantity.toString(), balance_after: largeQuantity.toString() }]);
  expect((await pool.query(`select kind, count(*)::int as count from game.inventory_movements
    where operation_id = $1 group by kind order by kind`, [id])).rows)
    .toEqual([{ kind: "stack", count: 1 }, { kind: "grant", count: 3 }]);
}, 15_000);

test("reverte efeitos parciais e impede gasto concorrente além do ouro ou estoque disponível", async () => {
  const owner = await createAccount();
  const key = await operationKey();
  const failure = {
    operationKey: key, reason: "test-consumption", gold: 3n,
    stacks: [{ itemId: "training-material", quantity: -1n }],
  };
  await api().get(DatabaseService).db.transaction(async (tx) => {
    await expect(applyAssetChanges(tx, owner.id, failure)).rejects.toMatchObject({ status: 409 });
  });
  expect(await readInventory(owner)).toEqual(emptyInventory);
  expect((await pool.query("select id from game.economy_operations where account_id = $1", [owner.id])).rows).toEqual([]);

  const reward = { operationKey: key, reason: "test-reward", gold: 5n,
    stacks: [{ itemId: "training-material", quantity: 1n }] };
  await expect(api().get(DatabaseService).db.transaction(async (tx) => {
    await applyAssetChanges(tx, owner.id, reward);
    throw new Error("Falha na liquidação");
  })).rejects.toThrow("Falha na liquidação");
  expect(await readInventory(owner)).toEqual(emptyInventory);
  expect((await changeAssets(owner, reward)).repeated).toBe(false);

  const overspend = (operationKey: string) => changeAssets(owner, { ...failure, operationKey, gold: -5n });
  const spendKeys = await Promise.all([operationKey(), operationKey()]);
  const attempts = await Promise.allSettled(spendKeys.map(overspend));
  expect(attempts.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
  for (const attempt of attempts) {
    if (attempt.status === "rejected") expect(attempt.reason).toMatchObject({ status: 409 });
  }
  expect(await readInventory(owner)).toEqual(emptyInventory);
  const maxQuantity = 9_223_372_036_854_775_807n;
  await changeAssets(owner, { operationKey: await operationKey(), reason: "test-reward", gold: maxQuantity });
  await expect(changeAssets(owner, { operationKey: await operationKey(), reason: "test-reward", gold: 1n }))
    .rejects.toMatchObject({ status: 400 });
  expect((await readInventory(owner)).gold).toBe(maxQuantity.toString());
  await expect(pool.query("update game.account_wallets set gold_balance = -1 where account_id = $1", [owner.id]))
    .rejects.toMatchObject({ code: "23514", constraint: "account_wallets_balance_nonnegative" });
  await expect(pool.query("update game.inventory_stacks set quantity = -1 where account_id = $1", [owner.id]))
    .rejects.toMatchObject({ code: "23514", constraint: "inventory_stacks_quantity_nonnegative" });
}, 15_000);

test("valida compatibilidade e propriedade ao equipar e devolve o item ao excluir o personagem", async () => {
  const owner = await createAccount();
  const other = await createAccount();
  const warrior = await createCharacter(owner, "warrior", 1);
  const mage = await createCharacter(owner, "mage", 2);
  const foreignWarrior = await createCharacter(other, "warrior", 1);
  await changeAssets(owner, {
    operationKey: await operationKey(), reason: "test-reward",
    equipmentGrants: ["training-boots", "training-boots", "training-sword"],
  });
  const stock = await readInventory(owner);
  const boots = equipmentId(stock, "training-boots");
  const spareBoots = identity.parse(stock.equipment.find((item) => item.definitionId === "training-boots" && item.id !== boots)).id;
  const sword = equipmentId(stock, "training-sword");

  expect((await equip(owner, warrior, "main-hand", sword, "inválida")).statusCode).toBe(400);
  expect((await equip(owner, warrior, "head", sword)).statusCode).toBe(400);
  expect((await equip(owner, mage, "main-hand", sword)).statusCode).toBe(400);
  expect((await equip(owner, warrior, "feet", boots)).statusCode).toBe(400);
  expect((await equip(other, foreignWarrior, "main-hand", sword)).statusCode).toBe(404);
  expect((await equip(owner, foreignWarrior, "main-hand", sword)).statusCode).toBe(404);
  expect(await readInventory(owner)).toEqual(stock);
  await expect(pool.query(`insert into game.character_equipment (account_id, character_id, slot, equipment_id)
    values ($1, $2, 'main-hand', $3)`, [other.id, foreignWarrior, sword]))
    .rejects.toMatchObject({ code: "23503", constraint: "character_equipment_instance_owner_fk" });

  await pool.query("update game.characters set level = 2 where id in ($1, $2)", [warrior, mage]);
  const warriorKey = randomUUID();
  const mageKey = randomUUID();
  const contenders = await Promise.all([equip(owner, warrior, "feet", boots, warriorKey), equip(owner, mage, "feet", boots, mageKey)]);
  expect(contenders.map(({ statusCode }) => statusCode).sort()).toEqual([204, 409]);
  const [winner, loser] = contenders[0]?.statusCode === 204 ? [warrior, mage] : [mage, warrior];
  const key = winner === warrior ? warriorKey : mageKey;
  expect((await equip(owner, loser, "feet", boots, key)).statusCode).toBe(409);
  expect((await equip(owner, loser, "feet", boots)).statusCode).toBe(409);
  await expect(pool.query(`insert into game.character_equipment (account_id, character_id, slot, equipment_id)
    values ($1, $2, 'feet', $3)`, [owner.id, loser, boots])).rejects.toMatchObject({ code: "23505" });
  const characterUrl = `/characters/${warrior}`;
  expect((await equip(owner, warrior, "main-hand", sword)).statusCode).toBe(204);
  const character = await api().inject({ method: "GET", url: characterUrl, headers: owner.headers });
  const build = { revision: winner === warrior ? 2 : 1, weaponId: "training-sword" };
  expect(character.json()).toMatchObject({ builds: [{ ...build, mode: "pve" }, { ...build, mode: "pvp" }] });

  expect((await equip(owner, winner, "feet", null)).statusCode).toBe(204);
  expect((await equip(owner, loser, "feet", boots)).statusCode).toBe(204);
  expect((await equip(owner, winner, "feet", boots, key)).statusCode).toBe(204);
  expect((await readInventory(owner)).equipment.find(({ id }) => id === boots)?.equipped)
    .toEqual({ characterId: loser, slot: "feet" });

  const deletionUrl = `/characters/${loser}`;
  const replacementKey = randomUUID();
  expect((await equip(owner, loser, "feet", spareBoots, replacementKey)).statusCode).toBe(204);
  const feetMovements = await pool.query(`select m.kind, m.equipment_id from game.inventory_movements m
    join game.economy_operations o on o.id = m.operation_id where o.account_id = $1 and o.operation_key = $2`,
  [owner.id, replacementKey]);
  expect(feetMovements.rows).toHaveLength(2);
  expect(feetMovements.rows).toEqual(expect.arrayContaining([
    { kind: "unequip", equipment_id: boots }, { kind: "equip", equipment_id: spareBoots },
  ]));
  expect((await readInventory(owner)).equipment.find(({ id }) => id === boots)?.equipped).toBeNull();

  const race = await Promise.all([
    api().inject({ method: "DELETE", url: deletionUrl, headers: owner.headers }),
    equip(owner, loser, "feet", boots),
  ]);
  expect(race[0]?.statusCode).toBe(204);
  expect([204, 404]).toContain(race[1]?.statusCode);
  const afterDeletion = await readInventory(owner);
  expect(afterDeletion.equipment.find(({ id }) => id === boots)?.equipped).toBeNull();
  expect(afterDeletion.equipment.find(({ id }) => id === spareBoots)?.equipped).toBeNull();
  expect((await equip(owner, winner, "feet", boots)).statusCode).toBe(204);
  expect((await pool.query(`select m.kind, m.equipment_id from game.inventory_movements m
    join game.economy_operations o on o.id = m.operation_id
    where o.kind = 'character-delete' and m.character_id = $1 and m.slot = 'feet'`, [loser])).rows)
    .toEqual([{ kind: "unequip", equipment_id: race[1]?.statusCode === 204 ? boots : spareBoots }]);
}, 15_000);
