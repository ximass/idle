/** D-311: Mago e Clérigo compartilham equipamentos, em arquivo próprio pelo limite de cadastros por minuto. */
import { randomBytes, randomUUID } from "node:crypto";
import { currentInventoryContent, gearInventoryContent, starterWeapons } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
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
    rarity: z.string(),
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
  const payload = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
  const register = await api().inject({ method: "POST", url: "/auth/register", payload });
  expect(register.statusCode).toBe(201);
  const { id } = identity.parse(register.json());
  const login = await api().inject({ method: "POST", url: "/auth/login", payload: loginCredentials(payload) });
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

/** Primeira instância livre da definição; as armas iniciais já chegam equipadas. */
function equipmentId(stock: Inventory, definitionId: string) {
  const item = stock.equipment.find((equipment) => equipment.definitionId === definitionId && equipment.equipped === null);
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

test("D-311: Mago e Clérigo compartilham equipamentos de qualquer versão, e a troca de arma respeita a build", async () => {
  const owner = await createAccount();
  const mage = await createCharacter(owner, "mage", 1);
  const cleric = await createCharacter(owner, "cleric", 2);
  await pool.query("update game.characters set level = 6 where id = any($1::uuid[])", [[mage, cleric]]);
  await changeAssets(owner, { operationKey: await operationKey(), reason: "test-reward", equipmentGrants: ["runed-staff", "iron-mace"] });
  // Instância de uma versão anterior, cuja definição lista só o Mago.
  const legacy = await pool.query(
    "insert into game.equipment_instances (account_id, definition_id, definition_version, rarity) values ($1, 'runed-staff', $2, 'common') returning id",
    [owner.id, gearInventoryContent.version],
  );
  const legacyId = identity.parse(legacy.rows[0]).id;
  expect(gearInventoryContent.equipment.find(({ id }) => id === "runed-staff")?.classes).toEqual(["mage"]);

  const published = z.object({ equipment: z.array(z.object({ id: z.string(), definitionId: z.string(), definitionVersion: z.string(), classes: z.array(z.string()) })) })
    .parse((await api().inject({ method: "GET", url: "/inventory", headers: owner.headers })).json()).equipment;
  const classesOf = (id: string) => published.find((entry) => entry.id === id)?.classes;
  expect(classesOf(legacyId)).toEqual(["mage", "cleric"]);
  expect(published.find(({ definitionId }) => definitionId === "iron-mace")).toMatchObject({
    definitionVersion: currentInventoryContent.version, classes: ["mage", "cleric", "paladin"],
  });
  expect(published.find(({ definitionId }) => definitionId === starterWeapons.cleric)?.classes).toEqual(["mage", "cleric"]);

  expect((await equip(owner, cleric, "main-hand", legacyId)).statusCode).toBe(204);
  const stock = await readInventory(owner);
  const staff = stock.equipment.find(({ definitionId, id }) => definitionId === "runed-staff" && id !== legacyId);
  expect((await equip(owner, cleric, "main-hand", identity.parse(staff).id)).statusCode).toBe(204);

  // O Mago com Bola de Fogo na build não troca o cajado por uma maça até remover a habilidade.
  const url = `/characters/${mage}`;
  expect((await api().inject({ method: "PUT", url: `${url}/skills/fireball`, headers: owner.headers, payload: { rank: 1 } })).statusCode).toBe(200);
  const pveRevision = async () => z.object({ builds: z.array(z.object({ mode: z.string(), revision: z.int() })) })
    .parse((await api().inject({ method: "GET", url, headers: owner.headers })).json()).builds.find(({ mode }) => mode === "pve")?.revision;
  const saveBuild = async (actions: readonly { skillId: string; condition: { kind: "always" } }[]) => api().inject({
    method: "PUT", url: `${url}/builds/pve`, headers: owner.headers, payload: { revision: await pveRevision(), actions, passives: [] },
  });
  expect((await saveBuild([{ skillId: "fireball", condition: { kind: "always" } }])).statusCode).toBe(200);
  const mace = equipmentId(stock, "iron-mace");
  const rejected = await equip(owner, mage, "main-hand", mace);
  expect(rejected.statusCode).toBe(400);
  expect(rejected.json()).toMatchObject({ message: expect.stringContaining("build PvE") });
  expect((await readInventory(owner)).equipment.find(({ id }) => id === mace)?.equipped).toBeNull();

  expect((await saveBuild([])).statusCode).toBe(200);
  expect((await equip(owner, mage, "main-hand", mace)).statusCode).toBe(204);
  expect((await readInventory(owner)).equipment.find(({ id }) => id === mace)?.equipped).toEqual({ characterId: mage, slot: "main-hand" });
  // Sem arma, o ataque básico volta ao cajado inicial, que atende à Bola de Fogo.
  expect((await equip(owner, mage, "main-hand", null)).statusCode).toBe(204);
  expect((await saveBuild([{ skillId: "fireball", condition: { kind: "always" } }])).statusCode).toBe(200);
  // Reequipa o cajado inicial: a migração 0010, testada no mesmo banco, trata personagens sem arma.
  expect((await equip(owner, mage, "main-hand", equipmentId(await readInventory(owner), starterWeapons.mage))).statusCode).toBe(204);
});
