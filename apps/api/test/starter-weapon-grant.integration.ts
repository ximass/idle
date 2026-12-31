/**
 * D-328 e D-348: a conta recebe a arma inicial e as poções iniciais de cada classe uma única vez, mesmo com criar e excluir
 * personagens em repetição.
 */
import { randomUUID } from "node:crypto";
import { characterDetail } from "@medieval-rpg/contracts";
import { starterPotions, starterWeapons } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp } from "../src/app.js";
import { greenFieldsRunner } from "../src/activities/pve-runner.js";
import { DatabaseService } from "../src/db/database.service.js";
import { lockEconomyAccount } from "../src/economy/economy-operation.js";
import { grantStarterWeapon } from "../src/economy/equipment.service.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [greenFieldsRunner] });
  await app.init();
}, 10_000);

afterAll(async () => {
  try { await app?.close(); } finally { await pool.end(); }
});

function create(owner: Owner, classId: string, slot: number) {
  return f.post(owner, "/characters", { classId, slot }, null);
}

async function created(owner: Owner, classId: string, slot: number) {
  const response = await create(owner, classId, slot);
  expect(response.statusCode, response.body).toBe(201);
  return characterDetail.parse(response.json());
}

async function remove(owner: Owner, characterId: string) {
  const response = await f.api().inject({ method: "DELETE", url: `/characters/${characterId}`, headers: owner.headers });
  expect(response.statusCode, response.body).toBe(204);
}

async function grants(owner: Owner) {
  const { rows } = await pool.query<{ class_id: string; equipment_id: string; operation_id: string }>(
    "select class_id, equipment_id, operation_id from game.account_starter_weapon_grants where account_id = $1 order by class_id", [owner.id]);
  return rows;
}

async function starterInstances(owner: Owner) {
  return (await f.inventoryOf(owner)).equipment.filter(({ definitionId }) => Object.values<string>(starterWeapons).includes(definitionId));
}

function potionsOf(owner: Owner) {
  return f.stackOf(owner, starterPotions.itemId);
}

/** Movimentos das operações de poções iniciais da conta, com a instância da arma que lhes serve de chave. */
async function potionMovements(owner: Owner) {
  const { rows } = await pool.query<{ operation_key: string; kind: string; item_id: string; quantity: string; quantity_after: string }>(
    `select o.operation_key, m.kind, m.item_id, m.quantity::text as quantity, m.quantity_after::text as quantity_after
     from game.economy_operations o join game.inventory_movements m on m.operation_id = o.id
     where o.account_id = $1 and o.kind = 'assets' and o.reason = 'starter-potions' order by m.quantity_after`, [owner.id]);
  return rows;
}

test("a primeira criação concede e registra as poções iniciais de cada classe", async () => {
  const owner = await f.newAccount();
  expect(await potionsOf(owner)).toBe(0n);
  await created(owner, "cleric", 1);
  expect(await potionsOf(owner)).toBe(starterPotions.quantity);
  await created(owner, "mage", 2);
  expect(await potionsOf(owner)).toBe(2n * starterPotions.quantity);

  const granted = await grants(owner);
  const movement = (equipmentId: string | undefined, after: bigint) => ({
    operation_key: equipmentId, kind: "stack", item_id: starterPotions.itemId,
    quantity: starterPotions.quantity.toString(), quantity_after: after.toString(),
  });
  expect(await potionMovements(owner)).toEqual([
    movement(granted.find(({ class_id }) => class_id === "cleric")?.equipment_id, starterPotions.quantity),
    movement(granted.find(({ class_id }) => class_id === "mage")?.equipment_id, 2n * starterPotions.quantity),
  ]);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15_000);

test("uma conta que já recebeu a arma da classe não ganha poções retroativas ao recriá-la", async () => {
  const owner = await f.newAccount();
  const first = await created(owner, "paladin", 1);
  // Estado de uma conta anterior a D-348: a concessão da arma está registrada e não há operação de poções.
  await pool.query(`delete from game.inventory_movements where operation_id in
    (select id from game.economy_operations where account_id = $1 and reason = 'starter-potions')`, [owner.id]);
  await pool.query("delete from game.economy_operations where account_id = $1 and reason = 'starter-potions'", [owner.id]);
  await pool.query("delete from game.inventory_stacks where account_id = $1", [owner.id]);

  await remove(owner, first.id);
  await created(owner, "paladin", 1);
  expect(await potionsOf(owner)).toBe(0n);
  expect(await potionMovements(owner)).toEqual([]);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15_000);

test("a primeira criação concede, registra e equipa a arma inicial", async () => {
  const owner = await f.newAccount();
  const character = await created(owner, "warrior", 1);
  const weapons = await starterInstances(owner);
  expect(weapons).toEqual([expect.objectContaining({
    definitionId: starterWeapons.warrior, equipped: { characterId: character.id, slot: "main-hand" },
  })]);
  expect(await grants(owner)).toEqual([expect.objectContaining({ class_id: "warrior", equipment_id: weapons[0]?.id })]);
  await f.expectLedgerMatchesBalances(owner.id);
});

test("excluir e recriar a classe não concede outra arma, deixa a mão vazia e mantém o perfil e as atividades", async () => {
  const owner = await f.newAccount();
  const first = await created(owner, "warrior", 1);
  const [weapon] = await starterInstances(owner);
  await remove(owner, first.id);

  for (let round = 0; round < 3; round++) {
    const again = await created(owner, "warrior", 1);
    // Sem arma na mão, o perfil de combate segue usando a arma inicial da classe (D-294).
    expect(again.builds.map(({ weaponId }) => weaponId)).toEqual([starterWeapons.warrior, starterWeapons.warrior]);
    const stock = await f.inventoryOf(owner);
    expect(stock.equipment.filter(({ equipped }) => equipped?.characterId === again.id)).toEqual([]);
    expect(stock.equipment).toEqual([expect.objectContaining({ id: weapon?.id, definitionId: starterWeapons.warrior, equipped: null })]);

    // A exclusão encerra a atividade aberta.
    const started = await f.post(owner, "/activities", { characterId: again.id, locationId: "green-fields" });
    expect(started.statusCode, started.body).toBe(201);
    await remove(owner, again.id);
  }
  expect(await grants(owner)).toEqual([expect.objectContaining({ class_id: "warrior", equipment_id: weapon?.id })]);
  const operations = await pool.query("select count(*)::int as total from game.economy_operations where account_id = $1 and reason = 'starter-weapon'", [owner.id]);
  expect(operations.rows).toEqual([{ total: 1 }]);
  // D-348: recriar não repete as poções; só a primeira concessão fica no histórico.
  expect(await potionsOf(owner)).toBe(starterPotions.quantity);
  expect(await potionMovements(owner)).toHaveLength(1);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15_000);

test("outras classes recebem a própria arma uma única vez, mesmo com a primeira vendida ao Mercador", async () => {
  const owner = await f.newAccount();
  const warrior = await created(owner, "warrior", 1);
  const [sword] = await starterInstances(owner);
  expect((await f.unequip(owner, warrior.id, "main-hand")).statusCode).toBe(204);
  const sale = await f.sellToNpc(owner, sword?.id ?? "");
  expect(sale.statusCode, sale.body).toBeLessThan(300);
  await remove(owner, warrior.id);

  // A instância deixou de existir, mas a concessão continua registrada: recriar a classe não gera outra.
  await created(owner, "warrior", 1);
  expect(await starterInstances(owner)).toEqual([]);
  await created(owner, "mage", 2);
  expect((await starterInstances(owner)).map(({ definitionId }) => definitionId)).toEqual([starterWeapons.mage]);
  expect((await grants(owner)).map(({ class_id }) => class_id)).toEqual(["mage", "warrior"]);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15_000);

test("criações simultâneas da mesma classe concedem no máximo uma arma", async () => {
  const owner = await f.newAccount();
  const [a, b] = await Promise.all([create(owner, "archer", 1), create(owner, "archer", 2)]);
  expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
  expect(await starterInstances(owner)).toHaveLength(1);
  expect(await grants(owner)).toHaveLength(1);
  expect(await potionsOf(owner)).toBe(starterPotions.quantity);

  // Recriação concorrente depois da exclusão: nenhuma arma nova.
  const winner = characterDetail.parse((a.statusCode === 201 ? a : b).json());
  await remove(owner, winner.id);
  const again = await Promise.all([create(owner, "archer", 1), create(owner, "archer", 2), create(owner, "archer", 3)]);
  expect(again.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409, 409]);
  expect(await starterInstances(owner)).toHaveLength(1);
  expect(await potionsOf(owner)).toBe(starterPotions.quantity);
  expect(await potionMovements(owner)).toHaveLength(1);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15_000);

test("a concessão é barrada na tabela mesmo com personagens distintos da mesma classe disputando a conta", async () => {
  const owner = await f.newAccount();
  // Personagens já excluídos podem repetir a classe; só o registro da concessão impede a segunda arma.
  const ids: string[] = [];
  for (const slot of [1, 2, 3]) {
    const { rows } = await pool.query<{ id: string }>(
      `insert into game.characters (account_id, class_id, slot, name, deleted_at) values ($1, 'rogue', $2, $3, now()) returning id`,
      [owner.id, slot, `Antigo${slot}`]);
    ids.push(rows[0]?.id ?? randomUUID());
  }
  const results = await Promise.all(ids.map((characterId) => f.api().get(DatabaseService).db.transaction(async (tx) => {
    await lockEconomyAccount(tx, owner.id);
    return grantStarterWeapon(tx, owner.id, characterId, "rogue");
  })));
  expect(results.filter((result) => result !== null)).toHaveLength(1);
  expect(await grants(owner)).toHaveLength(1);
  expect(await starterInstances(owner)).toHaveLength(1);
  expect(await potionsOf(owner)).toBe(starterPotions.quantity);
  expect(await potionMovements(owner)).toHaveLength(1);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15_000);
