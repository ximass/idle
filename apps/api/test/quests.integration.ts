import { randomUUID } from "node:crypto";
import { apiError, questClaimResult, questList } from "@medieval-rpg/contracts";
import { marketRules, npcCatalog, questCatalog } from "@medieval-rpg/game-content";
import { professionExperienceForLevel, professionLevelForExperience } from "@medieval-rpg/game-engine";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { ActivitiesService } from "../src/activities/activities.service.js";
import {
  craftingRunner, gatheringRunner, npcCraftingRunner, npcGatheringRunner, regionTwoCraftingRunner, regionTwoGatheringRunner,
} from "../src/activities/profession-runner.js";
import { eldoriaOutskirtsRunner, fangDenClassGearRunner, greenFieldsClassGearRunner, greenFieldsRunner } from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { DatabaseService } from "../src/db/database.service.js";
import { capitalContent } from "../src/economy/capital-content.js";
import { readQuestFacts } from "../src/quests/quest-facts.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 4);
const dayMs = 24 * 3_600_000;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
const { api } = f;
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

// A Q10 conta as vitórias na Orla do Bosque pelo executor real de produção: o mapeamento vem do registro de executores
// (`locationId`), nunca do texto do `runner_id`; o `ghostRunnerId` abaixo prova a recusa de um id que nenhum executor atende.
const ghostRunnerId = "pve-solo:green-fields:never-registered";
const quests = questCatalog.quests;
const potion = "minor-health-potion";

const base = { experience: "0", gold: "0", loot: [], equipmentGrants: [], consumed: [], returned: [] };
const victories = (total: number) => ({ ...base, totals: { victories: total, defeats: 0, draws: 0, interrupted: 0 } });
const clears = (total: number) => ({ ...victories(total), clears: total });
const crafted = (...completed: { recipeId: string; units: number }[]) => ({
  ...base,
  profession: { kind: "crafting", completed, progress: [], goldConsumed: "0", goldReturned: "0", learnedRecipes: [] },
});

/** Injeta uma atividade encerrada da conta com as liquidações dadas: o estado que a API leria depois de liquidar. */
async function settle(accountId: string, runnerId: string, summaries: readonly object[]) {
  const { rows } = await pool.query<{ id: string }>(
    `insert into game.activities (account_id, runner_id, engine_version, content_version, schema_version, seed, started_at, expires_at,
       continuous, stop_ms, processed_ms, checkpoint, finished_at, end_reason)
     values ($1, $2, 'test', 'test', 1, 'seed', $3::timestamptz, $3::timestamptz + interval '12 hours', false, 0, 0, '{}'::jsonb, $3::timestamptz, 'stopped')
     returning id`, [accountId, runnerId, new Date(epoch).toISOString()]);
  const id = rows[0]?.id;
  if (id === undefined) throw new Error("Atividade de teste não criada.");
  for (const [index, summary] of summaries.entries()) {
    await pool.query(
      "insert into game.activity_settlements (activity_id, from_ms, to_ms, closing, summary) values ($1, $2, $3, false, $4::jsonb)",
      [id, index * 1_000, index * 1_000 + 1_000, JSON.stringify(summary)]);
  }
}

async function addTraining(accountId: string, count: number) {
  for (let index = 0; index < count; index += 1) {
    await pool.query(
      `insert into game.arena_training_matches (account_id, operation_key, rules_version, engine_version, content_version, schema_version,
         opponent, input, equipment_appearance, outcome, duration_ms, created_at)
       values ($1, $2, 'test', 'test', 'test', 1, '{}'::jsonb, '{}'::jsonb, '{}'::jsonb, 'victory', 1000, $3::timestamptz)`,
      [accountId, randomUUID(), new Date(epoch).toISOString()]);
  }
}

const claim = (owner: Owner, id: string, key?: string | null) => f.post(owner, `/quests/${id}/claim`, {}, key);

async function listOf(owner: Owner) {
  const response = await f.get(owner, "/quests");
  expect(response.statusCode, response.body).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  return questList.parse(response.json());
}

async function stateOf(owner: Owner, id: string) {
  const entry = (await listOf(owner)).quests.find((item) => item.id === id);
  if (entry === undefined) throw new Error(`Missão ${id} ausente.`);
  return entry;
}

async function claimRows(accountId: string) {
  const { rows } = await pool.query<{ quest_id: string; catalog_version: string; kind: string; reason: string; account_ok: boolean }>(
    `select c.quest_id, c.catalog_version, o.kind::text as kind, o.reason, o.account_id = c.account_id as account_ok
     from game.account_quest_claims c join game.economy_operations o on o.id = c.operation_id
     where c.account_id = $1 order by o.created_at, c.quest_id`, [accountId]);
  return rows;
}

async function operationCount(accountId: string, kind = "quest-claim") {
  const { rows } = await pool.query<{ total: number }>(
    "select count(*)::int as total from game.economy_operations where account_id = $1 and kind = $2", [accountId, kind]);
  return rows[0]?.total ?? 0;
}

/** Ouro, pilha de poção e quantidade de linhas do ledger dessa conta, para provar a ausência de efeito. */
async function snapshot(owner: Owner) {
  const wallet = await pool.query<{ rows: number }>(
    "select count(*)::int as rows from game.wallet_transactions t join game.economy_operations o on o.id = t.operation_id where o.account_id = $1", [owner.id]);
  const moves = await pool.query<{ rows: number }>(
    "select count(*)::int as rows from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id where o.account_id = $1 and m.kind = 'stack'", [owner.id]);
  return { gold: await f.goldOf(owner), potions: await f.stackOf(owner, potion), wallet: wallet.rows[0]?.rows, movements: moves.rows[0]?.rows,
    operations: await operationCount(owner.id), claims: (await claimRows(owner.id)).length };
}

async function readFacts(accountId: string) {
  const activities = api().get(ActivitiesService);
  return api().get(DatabaseService).db.transaction((tx) => readQuestFacts(tx, accountId, {
    runnerLocation: (runnerId) => activities.runnerLocation(runnerId),
    professionExperienceCurve: (activities.professionRunner("crafting")?.content ?? capitalContent.professions).experienceCurve,
  }));
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, {
    runners: [
      greenFieldsRunner, greenFieldsClassGearRunner, fangDenClassGearRunner, eldoriaOutskirtsRunner,
      gatheringRunner, craftingRunner, npcGatheringRunner, npcCraftingRunner, regionTwoGatheringRunner, regionTwoCraftingRunner,
    ],
    now: () => epoch,
  });
  await app.init();
}, 10_000);

afterAll(async () => {
  try {
    await f.closeMarketListings();
    await app?.close();
  } finally {
    await pool.end();
  }
});

test("sem sessão, listar e reivindicar respondem 401", async () => {
  expect((await api().inject({ method: "GET", url: "/quests" })).statusCode).toBe(401);
  expect((await api().inject({ method: "POST", url: `/quests/${quests[0]?.id}/claim`, headers: { "idempotency-key": randomUUID() } })).statusCode).toBe(401);
});

test("a conta nova vê as dez missões na ordem, com texto, objetivo, recompensa em string e só a primeira ativa", async () => {
  const owner = await f.newAccount();
  const list = await listOf(owner);
  expect(list.version).toBe(questCatalog.version);
  expect(list.quests.map(({ id }) => id)).toEqual(quests.map(({ id }) => id));
  expect(list.quests.map(({ order }) => order)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  expect(list.quests.map(({ state }) => state)).toEqual(["active", ...Array<string>(9).fill("locked")]);
  expect(list.quests.every(({ current }) => current === 0)).toBe(true);
  expect(list.quests[0]).toMatchObject({
    title: "Primeiro herói", objective: { kind: "character-count" }, target: 1,
    reward: { gold: "50", stacks: [{ itemId: potion, quantity: "5" }] },
  });
  expect(list.quests[1]).toMatchObject({ objective: { kind: "location-victories", locationId: "green-fields" }, target: 1 });
  expect(list.quests[4]).toMatchObject({ objective: { kind: "recipe-crafted" }, target: 1 });
  expect(list.quests[9]).toMatchObject({ objective: { kind: "location-victories", locationId: "eldoria-outskirts" }, target: 10 });
  expect(list.quests.every(({ title, description }) => title !== "" && description !== "")).toBe(true);
  expect(quests.length).toBe(10);
});

test("cada fato da conta é derivado do estado liquidado, inclusive os de jsonb, sem contar outras contas, excluídos nem executores desconhecidos", async () => {
  const owner = await f.newAccount();
  const outsider = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  const mage = await f.newCharacter(owner, "mage", 2);
  const removed = await f.newCharacter(owner, "rogue", 3);
  await f.newCharacter(outsider, "warrior", 1);

  // Personagens: o excluído não entra em contagem, nível, pontos, habilidades nem profissões.
  await f.setLevel(warrior, 3);
  await f.setLevel(mage, 7);
  await f.setLevel(removed, 40);
  await pool.query("update game.characters set allocated_strength = 2, allocated_spirit = 1 where id = $1", [warrior]);
  await pool.query("update game.characters set allocated_intelligence = 2 where id = $1", [mage]);
  await pool.query("update game.characters set allocated_strength = 9, allocated_vitality = 9 where id = $1", [removed]);
  for (const skill of ["skill-a", "skill-b"]) await pool.query("insert into game.character_skills (character_id, skill_id, rank) values ($1, $2, 1)", [warrior, skill]);
  await pool.query("insert into game.character_skills (character_id, skill_id, rank) values ($1, 'skill-a', 2)", [mage]);
  for (const skill of ["s1", "s2", "s3", "s4", "s5"]) await pool.query("insert into game.character_skills (character_id, skill_id, rank) values ($1, $2, 1)", [removed, skill]);
  const curve = capitalContent.professions.experienceCurve;
  const level3 = professionExperienceForLevel(3, curve);
  const level5 = professionExperienceForLevel(5, curve);
  await pool.query("insert into game.character_professions (character_id, profession_id, experience) values ($1, 'mining', $2), ($3, 'mining', $4), ($1, 'herbalism', 1)",
    [warrior, level3.toString(), mage, level5.toString()]);
  await pool.query("insert into game.character_professions (character_id, profession_id, experience) values ($1, 'woodcutting', $2)", [removed, level5.toString()]);
  await pool.query("update game.characters set deleted_at = now() where id = $1", [removed]);

  // Atividades: vitórias somadas por localidade (também de executores históricos), runs da dungeon e fabricação.
  await settle(owner.id, greenFieldsClassGearRunner.id, [victories(3), victories(2)]);
  await settle(owner.id, greenFieldsRunner.id, [victories(4)]);
  await settle(owner.id, eldoriaOutskirtsRunner.id, [victories(6), base]);
  await settle(owner.id, fangDenClassGearRunner.id, [clears(2), clears(1)]);
  await settle(owner.id, ghostRunnerId, [victories(100)]);
  await settle(owner.id, regionTwoCraftingRunner.id, [crafted({ recipeId: "recipe-a", units: 2 }, { recipeId: "recipe-b", units: 1 }), crafted({ recipeId: "recipe-a", units: 3 }), base]);
  await settle(owner.id, regionTwoGatheringRunner.id, [{ ...base, profession: { kind: "gathering", completed: [], progress: [], goldConsumed: "0", goldReturned: "0", learnedRecipes: [] } }]);
  await settle(outsider.id, greenFieldsClassGearRunner.id, [victories(50)]);
  await settle(outsider.id, fangDenClassGearRunner.id, [clears(50)]);
  await settle(outsider.id, craftingRunner.id, [crafted({ recipeId: "recipe-a", units: 50 })]);
  await addTraining(owner.id, 2);
  await addTraining(outsider.id, 5);

  // Mercador (API): duas compras e uma venda; o anúncio cancelado ainda conta, o de outra conta não.
  const [first, second] = npcCatalog.merchant.sells;
  if (first === undefined || second === undefined) throw new Error("O Mercador não vende itens.");
  await f.grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ore", quantity: 20n }] });
  for (const { itemId, priceGold } of [first, second]) {
    expect((await f.post(owner, "/capital/merchant/purchases", { itemId, quantity: 1, expectedTotalGold: priceGold.toString() })).statusCode).toBe(200);
  }
  expect((await f.post(owner, "/capital/merchant/sales", { stacks: [{ itemId: "copper-ore", quantity: "5" }], equipmentIds: [], expectedTotalGold: "5" })).statusCode).toBe(200);
  const outsiderPurchase = await f.post(outsider, "/capital/merchant/purchases", { itemId: first.itemId, quantity: 1, expectedTotalGold: first.priceGold.toString() });
  expect(outsiderPurchase.statusCode).toBe(409);
  await f.grant(owner.id, { stacks: [{ itemId: "pine-log", quantity: 5n }] });
  await f.grant(outsider.id, { stacks: [{ itemId: "pine-log", quantity: 5n }] });
  const duration = marketRules.listingDurationsMs[0] ?? dayMs;
  const listing = (who: Owner) => f.post(who, "/market/listings", { kind: "stack", itemId: "pine-log", quantity: "2", unitPriceGold: "5", durationMs: duration });
  const listed = await listing(owner);
  expect(listed.statusCode, listed.body).toBe(201);
  const cancelled = await f.post(owner, `/market/listings/${(listed.json() as { id: string }).id}/cancel`, {});
  expect(cancelled.statusCode, cancelled.body).toBe(200);
  expect((await listing(owner)).statusCode).toBe(201);
  expect((await listing(outsider)).statusCode).toBe(201);

  expect(await readFacts(owner.id)).toEqual({
    characterCount: 2,
    highestCharacterLevel: 7,
    highestAllocatedAttributePoints: 3,
    highestLearnedSkillCount: 2,
    locationVictories: { "green-fields": 9, "eldoria-outskirts": 6, "fang-den": 3 },
    dungeonClears: 3,
    arenaTrainingMatches: 2,
    professionLevels: { mining: professionLevelForExperience(level5, curve), herbalism: professionLevelForExperience(1n, curve) },
    craftedUnits: { "recipe-a": 5, "recipe-b": 1 },
    merchantPurchases: 2,
    merchantSales: 1,
    marketListings: 2,
  });
  // O retrato da outra conta não recebe nada da primeira: só o que ela mesma fez.
  expect(await readFacts(outsider.id)).toMatchObject({
    characterCount: 1, locationVictories: { "green-fields": 50, "fang-den": 50 }, dungeonClears: 50, craftedUnits: { "recipe-a": 50 },
    arenaTrainingMatches: 5, merchantPurchases: 0, merchantSales: 0, marketListings: 1, highestLearnedSkillCount: 0,
  });
  // Conta sem nenhuma atividade: tudo zero.
  expect(await readFacts((await f.newAccount()).id)).toEqual({
    characterCount: 0, highestCharacterLevel: 0, highestAllocatedAttributePoints: 0, highestLearnedSkillCount: 0, locationVictories: {},
    dungeonClears: 0, arenaTrainingMatches: 0, professionLevels: {}, craftedUnits: {}, merchantPurchases: 0, merchantSales: 0, marketListings: 0,
  });
  await f.expectLedgerMatchesBalances(owner.id);
}, 30_000);

test("a cadeia é linear estrita: só a primeira não reivindicada paga, e o progresso das seguintes aparece bloqueado", async () => {
  const owner = await f.newAccount();
  // O fato da Q2 já vale, mas a Q1 ainda não foi reivindicada (nem há personagem).
  await settle(owner.id, greenFieldsClassGearRunner.id, [victories(1)]);
  const before = await listOf(owner);
  expect(before.quests.slice(0, 3).map(({ state, current }) => [state, current])).toEqual([["active", 0], ["locked", 1], ["locked", 0]]);
  const untouched = await snapshot(owner);
  const notMet = await claim(owner, "recruit-first-hero");
  expect(notMet.statusCode, notMet.body).toBe(409);
  const locked = await claim(owner, "first-expedition");
  expect(locked.statusCode, locked.body).toBe(409);
  expect(apiError.parse(locked.json()).message).toMatch(/anterior/);
  expect(await snapshot(owner)).toEqual(untouched);

  await f.newCharacter(owner, "warrior", 1);
  expect((await stateOf(owner, "recruit-first-hero")).state).toBe("claimable");
  // Ainda bloqueada, mesmo cumprida: a Q2 só abre depois da Q1.
  expect((await claim(owner, "first-expedition")).statusCode).toBe(409);
  const first = await claim(owner, "recruit-first-hero");
  expect(first.statusCode, first.body).toBe(200);
  expect(questClaimResult.parse(first.json())).toEqual({ questId: "recruit-first-hero", reward: { gold: "50", stacks: [{ itemId: potion, quantity: "5" }] } });
  expect(await f.goldOf(owner)).toBe(50n);
  expect(await f.stackOf(owner, potion)).toBe(5n);
  // A Q2 já estava cumprida (fato retroativo) e agora é a reivindicável.
  const after = await listOf(owner);
  expect(after.quests.slice(0, 3).map(({ state, current }) => [state, current])).toEqual([["claimed", 1], ["claimable", 1], ["locked", 0]]);

  // Reivindicar de novo, com outra chave, a que já foi paga recusa sem efeito.
  const paid = await snapshot(owner);
  const again = await claim(owner, "recruit-first-hero");
  expect(again.statusCode, again.body).toBe(409);
  expect(apiError.parse(again.json()).message).toMatch(/já foi reivindicada/);
  // Pular para a Q3 (objetivo ainda pendente) também recusa.
  expect((await claim(owner, "spend-attribute-points")).statusCode).toBe(409);
  expect(await snapshot(owner)).toEqual(paid);
  expect(await claimRows(owner.id)).toEqual([{ quest_id: "recruit-first-hero", catalog_version: questCatalog.version, kind: "quest-claim", reason: "quest-claim", account_ok: true }]);
  await f.expectLedgerMatchesBalances(owner.id);
});

test("as dez missões se cumprem e se pagam em ordem, e o ledger fecha com 950 de ouro e as quantidades do catálogo", async () => {
  const owner = await f.newAccount();
  const hero = await f.newCharacter(owner, "warrior", 1);
  const pay = async (id: string) => {
    const response = await claim(owner, id);
    expect(response.statusCode, `${id}: ${response.body}`).toBe(200);
    expect(questClaimResult.parse(response.json()).questId).toBe(id);
  };
  await pay("recruit-first-hero");

  expect((await stateOf(owner, "first-expedition")).state).toBe("active");
  await settle(owner.id, greenFieldsClassGearRunner.id, [victories(1)]);
  await pay("first-expedition");

  expect((await stateOf(owner, "spend-attribute-points")).state).toBe("active");
  await f.setLevel(hero, 5);
  await pool.query("update game.characters set allocated_strength = 1 where id = $1", [hero]);
  await pay("spend-attribute-points");

  await pool.query("insert into game.character_skills (character_id, skill_id, rank) values ($1, 'any-skill', 1)", [hero]);
  await pay("learn-first-skill");

  await settle(owner.id, regionTwoCraftingRunner.id, [crafted({ recipeId: "any-recipe", units: 1 })]);
  await pay("first-craft");

  await f.grant(owner.id, { gold: 20n });
  const [item] = npcCatalog.merchant.sells;
  if (item === undefined) throw new Error("O Mercador não vende itens.");
  expect((await f.post(owner, "/capital/merchant/purchases", { itemId: item.itemId, quantity: 1, expectedTotalGold: item.priceGold.toString() })).statusCode).toBe(200);
  await pay("merchant-visit");

  await f.grant(owner.id, { stacks: [{ itemId: "pine-log", quantity: 3n }] });
  const listed = await f.post(owner, "/market/listings", { kind: "stack", itemId: "pine-log", quantity: "3", unitPriceGold: "5", durationMs: marketRules.listingDurationsMs[0] ?? dayMs });
  expect(listed.statusCode, listed.body).toBe(201);
  await pay("first-market-listing");

  await settle(owner.id, fangDenClassGearRunner.id, [clears(1)]);
  await pay("clear-fang-den");

  await addTraining(owner.id, 1);
  await pay("arena-training");

  await settle(owner.id, eldoriaOutskirtsRunner.id, [victories(9)]);
  const nine = await stateOf(owner, "enter-eldoria");
  expect([nine.state, nine.current, nine.target]).toEqual(["active", 9, 10]);
  expect((await claim(owner, "enter-eldoria")).statusCode).toBe(409);
  await settle(owner.id, eldoriaOutskirtsRunner.id, [victories(1)]);
  await pay("enter-eldoria");

  expect((await listOf(owner)).quests.every(({ state, current, target }) => state === "claimed" && current === target)).toBe(true);
  expect((await claimRows(owner.id)).map(({ quest_id }) => quest_id)).toEqual(quests.map(({ id }) => id));
  // 950 de recompensas, mais 20 de ouro concedidos e menos o que as compras e o anúncio consumiram.
  const rewardGold = quests.reduce((sum, { reward }) => sum + (reward.gold ?? 0n), 0n);
  expect(rewardGold).toBe(950n);
  const ledger = await pool.query<{ total: string }>(
    `select coalesce(sum(w.amount), 0)::text as total from game.wallet_transactions w join game.economy_operations o on o.id = w.operation_id
     where o.account_id = $1 and o.kind = 'quest-claim'`, [owner.id]);
  expect(ledger.rows[0]?.total).toBe("950");
  const stacks = await pool.query<{ item_id: string; total: string }>(
    `select m.item_id, sum(m.quantity)::text as total from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id
     where o.account_id = $1 and o.kind = 'quest-claim' group by m.item_id order by m.item_id`, [owner.id]);
  expect(stacks.rows).toEqual([
    { item_id: "copper-ore", total: "10" }, { item_id: "flax-fiber", total: "20" }, { item_id: potion, total: "35" },
    { item_id: "pine-log", total: "20" }, { item_id: "silverleaf", total: "10" },
  ]);
  await f.expectLedgerMatchesBalances(owner.id);
}, 30_000);

test("repetir a chave devolve a mesma resposta sem novo efeito, e a mesma chave com outro corpo é 409", async () => {
  const owner = await f.newAccount();
  await f.newCharacter(owner, "warrior", 1);
  await settle(owner.id, greenFieldsClassGearRunner.id, [victories(1)]);
  const key = randomUUID();
  const first = await claim(owner, "recruit-first-hero", key);
  expect(first.statusCode, first.body).toBe(200);
  const paid = await snapshot(owner);
  expect(paid).toMatchObject({ gold: 50n, potions: 5n, operations: 1, claims: 1, wallet: 1, movements: 1 });

  const repeat = await claim(owner, "recruit-first-hero", key);
  expect(repeat.statusCode, repeat.body).toBe(200);
  expect(repeat.json()).toEqual(first.json());
  // A repetição ainda vale depois de a próxima missão avançar a cadeia.
  expect((await claim(owner, "first-expedition")).statusCode).toBe(200);
  const next = await snapshot(owner);
  expect((await claim(owner, "recruit-first-hero", key)).json()).toEqual(first.json());
  expect(await snapshot(owner)).toEqual(next);

  // Mesma chave, outra missão: o corpo (a missão) difere.
  const conflict = await claim(owner, "spend-attribute-points", key);
  expect(conflict.statusCode, conflict.body).toBe(409);
  expect(apiError.parse(conflict.json()).message).toBe("Chave de operação já utilizada.");
  expect(await snapshot(owner)).toEqual(next);

  // Cabeçalho ausente ou inválido recusa antes de qualquer efeito.
  expect((await claim(owner, "spend-attribute-points", null)).statusCode).toBe(400);
  expect((await claim(owner, "spend-attribute-points", "not-a-uuid")).statusCode).toBe(400);
  expect(await snapshot(owner)).toEqual(next);
  await f.expectLedgerMatchesBalances(owner.id);
});

test("reivindicações concorrentes pagam uma única vez, com chaves diferentes ou com a mesma chave", async () => {
  const owner = await f.newAccount();
  await f.newCharacter(owner, "warrior", 1);
  const racers = await Promise.all(Array.from({ length: 6 }, () => claim(owner, "recruit-first-hero")));
  expect(racers.map(({ statusCode }) => statusCode).toSorted()).toEqual([200, 409, 409, 409, 409, 409]);
  expect(await snapshot(owner)).toMatchObject({ gold: 50n, potions: 5n, operations: 1, claims: 1, wallet: 1, movements: 1 });

  const twin = await f.newAccount();
  await f.newCharacter(twin, "warrior", 1);
  const key = randomUUID();
  const same = await Promise.all(Array.from({ length: 5 }, () => claim(twin, "recruit-first-hero", key)));
  expect(same.map(({ statusCode }) => statusCode)).toEqual([200, 200, 200, 200, 200]);
  expect(new Set(same.map(({ body }) => body)).size).toBe(1);
  expect(await snapshot(twin)).toMatchObject({ gold: 50n, potions: 5n, operations: 1, claims: 1, wallet: 1, movements: 1 });
  await f.expectLedgerMatchesBalances(owner.id);
  await f.expectLedgerMatchesBalances(twin.id);
});

test("missão desconhecida é 404 e ID malformado é 400, sem efeito", async () => {
  const owner = await f.newAccount();
  await f.newCharacter(owner, "warrior", 1);
  const untouched = await snapshot(owner);
  expect((await claim(owner, "no-such-quest")).statusCode).toBe(404);
  expect((await claim(owner, "Not_Valid")).statusCode).toBe(400);
  expect(await snapshot(owner)).toEqual(untouched);
});

test("as contas são isoladas: pagar uma não paga nem avança a outra", async () => {
  const left = await f.newAccount();
  const right = await f.newAccount();
  await f.newCharacter(left, "warrior", 1);
  await f.newCharacter(right, "mage", 1);
  expect((await claim(left, "recruit-first-hero")).statusCode).toBe(200);
  expect((await stateOf(right, "recruit-first-hero")).state).toBe("claimable");
  expect(await f.goldOf(right)).toBe(0n);
  expect((await claim(right, "recruit-first-hero")).statusCode).toBe(200);
  expect(await f.goldOf(left)).toBe(50n);
  expect(await f.goldOf(right)).toBe(50n);
  // A chave de uma conta não colide com a da outra.
  const key = randomUUID();
  const other = await f.newAccount();
  await f.newCharacter(other, "archer", 1);
  await f.newCharacter(await f.newAccount(), "archer", 1);
  expect((await claim(other, "recruit-first-hero", key)).statusCode).toBe(200);
  await f.expectLedgerMatchesBalances(left.id);
  await f.expectLedgerMatchesBalances(right.id);
});

test("reivindicação de missão que o catálogo vigente não tem mais é ignorada na avaliação", async () => {
  const owner = await f.newAccount();
  await f.newCharacter(owner, "warrior", 1);
  const { rows } = await pool.query<{ id: string }>(
    "insert into game.economy_operations (account_id, kind, operation_key, fingerprint, reason) values ($1, 'quest-claim', $2, 'f', 'quest-claim') returning id",
    [owner.id, randomUUID()]);
  await pool.query("insert into game.account_quest_claims (account_id, quest_id, catalog_version, operation_id) values ($1, 'retired-quest', 'quests-old', $2)",
    [owner.id, rows[0]?.id]);
  expect((await stateOf(owner, "recruit-first-hero")).state).toBe("claimable");
  expect((await claim(owner, "recruit-first-hero")).statusCode).toBe(200);
  expect((await stateOf(owner, "recruit-first-hero")).state).toBe("claimed");
});

test("falha no pagamento desfaz tudo: sem reivindicação, sem operação e sem movimento", async () => {
  const owner = await f.newAccount();
  await f.newCharacter(owner, "warrior", 1);
  // Saldo no limite de armazenamento: o crédito de ouro estoura depois de a reivindicação já ter sido gravada.
  await pool.query("insert into game.account_wallets (account_id, gold_balance) values ($1, 9223372036854775807)", [owner.id]);
  const before = await snapshot(owner);
  const failed = await claim(owner, "recruit-first-hero");
  expect(failed.statusCode, failed.body).toBe(400);
  expect(await snapshot(owner)).toEqual(before);
  expect(await claimRows(owner.id)).toEqual([]);
  expect((await stateOf(owner, "recruit-first-hero")).state).toBe("claimable");
});
