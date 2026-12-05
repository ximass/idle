import { randomUUID } from "node:crypto";
import {
  enhancementAttempt, enhancementQuote, recyclingBatchLimit, recyclingPreview, recyclingResult, recyclingRule, recyclingRuleLimit,
  recyclingRuleList,
} from "@medieval-rpg/contracts";
import { enhancementDustItemId, enhancementRules, regionTwoEnhancementRules, regionTwoRecyclingRules } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { ActivitiesService } from "../src/activities/activities.service.js";
import { npcCraftingRunner, npcGatheringRunner } from "../src/activities/profession-runner.js";
import { createApp } from "../src/app.js";
import { fixtureRunner } from "./activity-fixture.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 3);
const minuteMs = 60_000;
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;

// O sorteio do aprimoramento é controlado só aqui: a fila é consumida em ordem e, sem ela, falha-se de propósito (9.999).
const rolls: number[] = [];
let fixedRoll: number | undefined;
let rollCalls = 0;
const nextRoll = () => {
  rollCalls += 1;
  return fixedRoll ?? rolls.shift() ?? 9_999;
};

const f = capitalFixture(() => app, pool);
const { api } = f;
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

const dust = enhancementDustItemId;
const enhanceUrl = "/blacksmith/enhancement";

/** Concede ouro e pó com um saldo exato para o teste. */
async function fund(owner: Owner, gold: bigint, dustAmount: bigint) {
  await f.grant(owner.id, { gold, stacks: dustAmount === 0n ? [] : [{ itemId: dust, quantity: dustAmount }] });
}

/** Corpo de uma tentativa: a instância e a cotação que o jogador viu (nível-alvo, ouro e pó). */
interface EnhanceBody { equipmentId: string; expectedTargetLevel: number; expectedGoldCost: string; expectedDustCost: string }

const enhanceWith = (owner: Owner, body: object, key?: string | null) => f.post(owner, enhanceUrl, body, key);

/** A cotação atual da instância, no formato que a tentativa confirma. */
async function quotedBody(owner: Owner, equipmentId: string): Promise<EnhanceBody> {
  const { next } = await quoteOf(owner, equipmentId);
  if (next === null) throw new Error("Equipamento sem próxima tentativa.");
  return { equipmentId, expectedTargetLevel: next.targetLevel, expectedGoldCost: next.goldCost, expectedDustCost: next.dustCost };
}

/** Tenta aprimorar sobre a cotação atual, como o cliente faz depois de mostrá-la. */
const enhance = async (owner: Owner, equipmentId: string, key?: string | null) => enhanceWith(owner, await quotedBody(owner, equipmentId), key);

async function attemptOf(response: Awaited<ReturnType<typeof enhance>>) {
  expect(response.statusCode).toBe(201);
  return enhancementAttempt.parse(response.json());
}

async function quoteOf(owner: Owner, equipmentId: string) {
  const response = await f.get(owner, `${enhanceUrl}/${equipmentId}`);
  expect(response.statusCode).toBe(200);
  return enhancementQuote.parse(response.json());
}

async function instanceOf(id: string) {
  const { rows } = await pool.query<{ enhancement_level: number; enhancement_invested_dust: string }>(
    "select enhancement_level, enhancement_invested_dust::text from game.equipment_instances where id = $1", [id]);
  return rows[0];
}

async function operationCount(accountId: string, kind: string) {
  const { rows } = await pool.query<{ total: number }>(
    "select count(*)::int as total from game.economy_operations where account_id = $1 and kind = $2", [accountId, kind]);
  return rows[0]?.total ?? 0;
}

/** UUID v7 válido e distinto por índice, para provar o limite do lote sem consultar o banco. */
const fakeId = (index: number) => `019ac9f0-0000-7000-8000-${index.toString(16).padStart(12, "0")}`;

const recycleUrl = "/blacksmith/recycling";
const preview = (owner: Owner, selection: object) => f.post(owner, `${recycleUrl}/preview`, { selection }, null);
const confirm = (owner: Owner, body: object, key?: string | null) => f.post(owner, `${recycleUrl}/confirm`, body, key);
const ofItems = (equipmentIds: string[]) => ({ kind: "items", equipmentIds });

async function previewOf(owner: Owner, selection: object) {
  const response = await preview(owner, selection);
  expect(response.statusCode).toBe(200);
  return recyclingPreview.parse(response.json());
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [fixtureRunner, npcGatheringRunner, npcCraftingRunner], now: () => now, enhancementRoll: nextRoll });
  await app.init();
}, 10_000);

beforeEach(() => {
  now = epoch;
  fixedRoll = undefined;
  rolls.length = 0;
});

afterAll(async () => {
  try { await app?.close(); } finally { await pool.end(); }
});

test("a cotação mostra chance, custo, nível e atributos antes e depois, exige sessão e respeita a propriedade", async () => {
  const owner = await f.newAccount();
  const other = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["iron-axe"] });
  const [axe] = await f.freeIds(owner, "iron-axe");
  if (axe === undefined) throw new Error("Machado ausente.");
  expect((await api().inject({ method: "GET", url: `${enhanceUrl}/${axe}` })).statusCode).toBe(401);

  const response = await f.get(owner, `${enhanceUrl}/${axe}`);
  expect(response.headers["cache-control"]).toBe("no-store");
  // Patamar 2 (nível mínimo 6): o multiplicador de custo é 3 sobre os 5 de ouro e os 2 de pó da primeira etapa.
  expect(enhancementQuote.parse(response.json())).toEqual({
    equipmentId: axe, definitionId: "iron-axe", rarity: "common", slot: "main-hand", minimumLevel: 6, currentLevel: 0, maxLevel: 10,
    equipped: null, rulesVersion: regionTwoEnhancementRules.version,
    next: {
      targetLevel: 1, successBps: 10_000, goldCost: "15", dustCost: "6",
      modifiersBefore: [{ kind: "flat", stat: "physicalAttack", amount: 4 }, { kind: "flat", stat: "criticalChanceBps", amount: 300 }],
      modifiersAfter: [{ kind: "flat", stat: "physicalAttack", amount: 4 }, { kind: "flat", stat: "criticalChanceBps", amount: 312 }],
    },
    available: { gold: "0", dust: "0" }, sufficient: false,
  });

  await fund(owner, 15n, 6n);
  expect(await quoteOf(owner, axe)).toMatchObject({ available: { gold: "15", dust: "6" }, sufficient: true });
  expect((await f.get(other, `${enhanceUrl}/${axe}`)).statusCode).toBe(404);
  expect((await f.get(owner, `${enhanceUrl}/${await f.newId()}`)).statusCode).toBe(404);
  expect((await f.get(owner, `${enhanceUrl}/invalid-id`)).statusCode).toBe(400);

  await f.seedEnhancement(axe, 10, 100n);
  expect(await quoteOf(owner, axe)).toMatchObject({ currentLevel: 10, next: null, sufficient: false });
}, 15000);

test("sucesso sobe um nível; a falha consome ouro e pó, preserva item e nível e não soma pó investido", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots"] });
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");
  await fund(owner, 1_000n, 20n);

  rolls.push(0);
  const first = await attemptOf(await enhance(owner, boots));
  expect(first).toMatchObject({
    equipmentId: boots, rulesVersion: regionTwoEnhancementRules.version, success: true, roll: 0, successBps: 10_000, levelBefore: 0, levelAfter: 1,
    goldSpent: "5", dustSpent: "2",
  });
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 1, enhancement_invested_dust: "2" });

  // +2 tem 85%: o sorteio 8.500 já falha (sucesso quando roll < chance).
  rolls.push(8_500);
  const failure = await attemptOf(await enhance(owner, boots));
  expect(failure).toMatchObject({ success: false, roll: 8_500, successBps: 8_500, levelBefore: 1, levelAfter: 1, goldSpent: "8", dustSpent: "2" });
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 1, enhancement_invested_dust: "2" });
  expect(await f.goldOf(owner)).toBe(1_000n - 5n - 8n);
  expect(await f.stackOf(owner, dust)).toBe(20n - 2n - 2n);

  rolls.push(8_499);
  const second = await attemptOf(await enhance(owner, boots));
  expect(second).toMatchObject({ success: true, roll: 8_499, levelBefore: 1, levelAfter: 2 });
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 2, enhancement_invested_dust: "4" });
  expect(await f.stackOf(owner, dust)).toBe(20n - 2n - 2n - 2n);

  const { equipment } = await f.inventoryOf(owner);
  const item = equipment.find(({ id }) => id === boots);
  expect(item).toMatchObject({ enhancementLevel: 2, rarity: "common" });
  expect(await quoteOf(owner, boots)).toMatchObject({ currentLevel: 2, next: { targetLevel: 3, successBps: 7_000, goldCost: "12", dustCost: "3" } });

  const attempts = await pool.query<{ roll_source: string; success: boolean; gold_spent: string; dust_spent: string; operation_id: string }>(
    `select roll_source, success, gold_spent::text, dust_spent::text, operation_id from game.enhancement_attempts
     where equipment_id = $1 order by created_at, id`, [boots]);
  expect(attempts.rows.map(({ roll_source, success, gold_spent, dust_spent }) => ({ roll_source, success, gold_spent, dust_spent }))).toEqual([
    { roll_source: "injected-test", success: true, gold_spent: "5", dust_spent: "2" },
    { roll_source: "injected-test", success: false, gold_spent: "8", dust_spent: "2" },
    { roll_source: "injected-test", success: true, gold_spent: "8", dust_spent: "2" },
  ]);
  // Ouro e pó de cada tentativa estão no histórico da mesma operação, sucesso ou falha.
  for (const { operation_id, gold_spent, dust_spent } of attempts.rows) {
    const wallet = await pool.query<{ amount: string }>("select amount::text from game.wallet_transactions where operation_id = $1", [operation_id]);
    const stack = await pool.query<{ item_id: string; quantity: string }>(
      "select item_id, quantity::text from game.inventory_movements where operation_id = $1", [operation_id]);
    expect(wallet.rows).toEqual([{ amount: `-${gold_spent}` }]);
    expect(stack.rows).toEqual([{ item_id: dust, quantity: `-${dust_spent}` }]);
  }
  await f.expectLedgerMatchesBalances(owner.id);
}, 15000);

test("o nível +10 recusa a tentativa sem sorteio nem débito e o banco impede estados incoerentes", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots"] });
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");
  await fund(owner, 5_000n, 500n);
  await f.seedEnhancement(boots, 10, 100n);

  const before = rollCalls;
  // Em +10 não há cotação; o servidor recusa pelo nível antes de conferir o que o cliente esperava.
  const refused = await enhanceWith(owner, { equipmentId: boots, expectedTargetLevel: 10, expectedGoldCost: "160", expectedDustCost: "16" });
  expect(refused.statusCode).toBe(409);
  expect(refused.json()).toMatchObject({ message: "O equipamento já está no nível máximo de aprimoramento." });
  expect(rollCalls).toBe(before);
  expect(await f.goldOf(owner)).toBe(5_000n);
  expect(await f.stackOf(owner, dust)).toBe(500n);
  expect(await operationCount(owner.id, "enhance")).toBe(0);

  const update = (set: string) => pool.query(`update game.equipment_instances set ${set} where id = $1`, [boots]);
  await expect(update("enhancement_level = 11")).rejects.toMatchObject({ code: "23514", constraint: "equipment_instances_enhancement_level_range" });
  await expect(update("enhancement_level = 3, enhancement_invested_dust = 2")).rejects.toMatchObject({ constraint: "equipment_instances_enhancement_state" });
  await expect(update("enhancement_level = 0, enhancement_invested_dust = 1, enhancement_rules_version = null"))
    .rejects.toMatchObject({ constraint: "equipment_instances_enhancement_state" });
  await expect(update("enhancement_invested_dust = -1")).rejects.toMatchObject({ code: "23514" });
  // A versão das regras acompanha o nível: nula em +0 e presente em qualquer nível aprimorado.
  await expect(update("enhancement_rules_version = null")).rejects.toMatchObject({ code: "23514", constraint: "equipment_instances_enhancement_rules_version" });
  await expect(update("enhancement_level = 0, enhancement_invested_dust = 0"))
    .rejects.toMatchObject({ code: "23514", constraint: "equipment_instances_enhancement_rules_version" });
  await expect(update("enhancement_level = 0, enhancement_invested_dust = 0, enhancement_rules_version = null")).resolves.toBeDefined();
}, 15000);

test("saldo insuficiente de ouro ou de pó não deixa efeito parcial", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots"] });
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");

  const before = rollCalls;
  await fund(owner, 4n, 100n);
  const noGold = await enhance(owner, boots);
  expect(noGold.statusCode).toBe(409);
  expect(noGold.json()).toMatchObject({ message: "Ouro insuficiente para o aprimoramento." });

  await f.grant(owner.id, { gold: 996n, stacks: [{ itemId: dust, quantity: -99n }] });
  const noDust = await enhance(owner, boots);
  expect(noDust.statusCode).toBe(409);
  expect(noDust.json()).toMatchObject({ message: "Pó de aprimoramento insuficiente." });

  expect(rollCalls).toBe(before);
  expect(await f.goldOf(owner)).toBe(1_000n);
  expect(await f.stackOf(owner, dust)).toBe(1n);
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 0, enhancement_invested_dust: "0" });
  expect(await operationCount(owner.id, "enhance")).toBe(0);
  expect((await pool.query("select 1 from game.enhancement_attempts where account_id = $1", [owner.id])).rows).toEqual([]);
  await f.expectLedgerMatchesBalances(owner.id);
}, 15000);

test("a repetição com a mesma chave devolve a mesma tentativa, sem novo sorteio nem novo débito", async () => {
  const owner = await f.newAccount();
  const other = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots", "training-boots"] });
  const [boots, spare] = await f.freeIds(owner, "training-boots");
  if (boots === undefined || spare === undefined) throw new Error("Botas ausentes.");
  await fund(owner, 100n, 10n);

  const key = randomUUID();
  rolls.push(0);
  const body = await quotedBody(owner, boots);
  const first = await enhanceWith(owner, body, key);
  const calls = rollCalls;
  // A repetição leva o mesmo pedido, com a cotação que o jogador viu antes da primeira tentativa.
  const repeated = await enhanceWith(owner, body, key);
  expect(repeated.statusCode).toBe(201);
  expect(repeated.json()).toEqual(first.json());
  expect(rollCalls).toBe(calls);
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 1, enhancement_invested_dust: "2" });
  expect(await f.goldOf(owner)).toBe(95n);
  expect(await f.stackOf(owner, dust)).toBe(8n);
  expect(await operationCount(owner.id, "enhance")).toBe(1);

  expect((await enhance(owner, spare, key)).statusCode).toBe(409);
  expect((await enhance(owner, boots, null)).statusCode).toBe(400);
  expect((await enhance(owner, boots, "não-é-uuid")).statusCode).toBe(400);
  expect((await enhanceWith(owner, { ...body, extra: true })).statusCode).toBe(400);
  expect((await enhanceWith(owner, { ...body, equipmentId: "x" })).statusCode).toBe(400);
  expect((await enhanceWith(owner, {})).statusCode).toBe(400);
  // Qualquer campo da cotação esperada é obrigatório e canônico.
  for (const field of ["expectedTargetLevel", "expectedGoldCost", "expectedDustCost"] as const) {
    const { [field]: _omitted, ...without } = body;
    expect([field, (await enhanceWith(owner, without)).statusCode]).toEqual([field, 400]);
  }
  for (const invalid of [
    { expectedTargetLevel: 0 }, { expectedTargetLevel: 11 }, { expectedTargetLevel: 1.5 }, { expectedTargetLevel: "1" },
    { expectedGoldCost: "05" }, { expectedGoldCost: "-1" }, { expectedGoldCost: 5 }, { expectedGoldCost: "" },
    { expectedDustCost: "2.0" }, { expectedDustCost: 2 }, { expectedDustCost: null },
  ]) expect([invalid, (await enhanceWith(owner, { ...body, ...invalid })).statusCode]).toEqual([invalid, 400]);
  // A mesma chave com outra cotação esperada é outra intenção: recusa sem efeito.
  expect((await enhanceWith(owner, { ...body, expectedGoldCost: "6" }, key)).statusCode).toBe(409);
  expect(rollCalls).toBe(calls);

  // O equipamento de outra conta responde 404 e não toca o ouro nem o pó de ninguém.
  await fund(other, 100n, 10n);
  expect((await enhanceWith(other, body)).statusCode).toBe(404);
  expect(await f.goldOf(other)).toBe(100n);
  expect(await f.stackOf(other, dust)).toBe(10n);
  expect(rollCalls).toBe(calls);
  await f.expectLedgerMatchesBalances(owner.id);
  await f.expectLedgerMatchesBalances(other.id);
}, 15000);

test("tentativas simultâneas na mesma instância, na mesma chave ou sobre o mesmo saldo nunca geram saldo negativo nem gasto duplo", async () => {
  fixedRoll = 0;
  const owner = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots", "training-boots"] });
  const [boots, spare] = await f.freeIds(owner, "training-boots");
  if (boots === undefined || spare === undefined) throw new Error("Botas ausentes.");

  // Duas chaves na mesma instância com a mesma cotação (+1: 5/2) e recursos para duas etapas (+1: 5/2; +2: 8/2): serializam, e
  // a segunda, que viu a cotação antiga, recebe 409 sem efeito (o nível-alvo agora é +2); com a cotação atualizada, sucede.
  await fund(owner, 13n, 4n);
  const stale = await quotedBody(owner, boots);
  const both = await Promise.all([enhanceWith(owner, stale), enhanceWith(owner, stale)]);
  expect(both.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  const loser = both.find(({ statusCode }) => statusCode === 409);
  expect(loser?.json()).toMatchObject({ message: "A cotação mudou; confira o aprimoramento novamente." });
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 1, enhancement_invested_dust: "2" });
  expect(await f.goldOf(owner)).toBe(8n);
  expect(await f.stackOf(owner, dust)).toBe(2n);
  expect(await operationCount(owner.id, "enhance")).toBe(1);
  const refreshed = await quotedBody(owner, boots);
  expect(refreshed).toMatchObject({ expectedTargetLevel: 2, expectedGoldCost: "8", expectedDustCost: "2" });
  expect(enhancementAttempt.parse((await enhanceWith(owner, refreshed)).json())).toMatchObject({ levelBefore: 1, levelAfter: 2 });
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 2, enhancement_invested_dust: "4" });
  expect(await f.goldOf(owner)).toBe(0n);
  expect(await f.stackOf(owner, dust)).toBe(0n);

  // Mesma chave duas vezes ao mesmo tempo: uma operação, um débito e a mesma resposta.
  await fund(owner, 100n, 10n);
  const key = randomUUID();
  const sameQuote = await quotedBody(owner, spare);
  const twins = await Promise.all([enhanceWith(owner, sameQuote, key), enhanceWith(owner, sameQuote, key)]);
  expect(twins.map(({ statusCode }) => statusCode)).toEqual([201, 201]);
  expect(twins[0]?.json()).toEqual(twins[1]?.json());
  expect(await f.goldOf(owner)).toBe(95n);

  // Recursos para uma só tentativa e duas instâncias: uma vence, a outra recebe 409 e o saldo nunca fica negativo.
  const rival = await f.newAccount();
  await f.grant(rival.id, { equipmentGrants: ["training-boots", "iron-cap"] });
  const [first] = await f.freeIds(rival, "training-boots");
  const [second] = await f.freeIds(rival, "iron-cap");
  if (first === undefined || second === undefined) throw new Error("Equipamentos ausentes.");
  await fund(rival, 5n, 2n);
  const [firstQuote, secondQuote] = [await quotedBody(rival, first), await quotedBody(rival, second)];
  const race = await Promise.all([enhanceWith(rival, firstQuote), enhanceWith(rival, secondQuote)]);
  expect(race.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  expect(await f.goldOf(rival)).toBe(0n);
  expect(await f.stackOf(rival, dust)).toBe(0n);
  const raised = [await instanceOf(first), await instanceOf(second)].filter((item) => item?.enhancement_level === 1);
  expect(raised).toHaveLength(1);
  expect(await operationCount(rival.id, "enhance")).toBe(1);
  await f.expectLedgerMatchesBalances(owner.id);
  await f.expectLedgerMatchesBalances(rival.id);
}, 20_000);

test("aprimorar um item equipado segue o fluxo de equipar: encerra a expedição, mas não a coleta; o item livre não encerra nada", async () => {
  const owner = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  const mage = await f.newCharacter(owner, "mage", 2);
  const cleric = await f.newCharacter(owner, "cleric", 3);
  await f.grant(owner.id, { equipmentGrants: ["training-boots"] });
  await fund(owner, 10_000n, 500n);
  const activities = api().get(ActivitiesService);
  const expedition = (characterId: string) => activities.start(owner.id, {
    characterId, runnerId: fixtureRunner.id, operationKey: randomUUID(), reserved: [],
  });
  const activityState = async (id: string) => (await pool.query<{ finished_at: Date | null; end_reason: string | null; released: boolean }>(
    `select a.finished_at, a.end_reason, (select bool_and(p.released_at is not null) from game.activity_participants p where p.activity_id = a.id) as released
     from game.activities a where a.id = $1`, [id])).rows[0];
  const weaponOf = async (characterId: string) => (await f.inventoryOf(owner)).equipment.find(({ equipped }) => equipped?.characterId === characterId);

  const warriorRun = await expedition(warrior);
  const mageRun = await expedition(mage);
  const gathering = await f.post(owner, "/professions/gathering", { characterId: cleric, nodeId: "green-fields:copper-vein" });
  expect(gathering.statusCode).toBe(201);
  const gatheringId = z.object({ id: z.uuidv7() }).parse(gathering.json()).id;
  now += 5 * minuteMs;

  // O item livre não está em uso por ninguém: nenhuma atividade é tocada.
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");
  rolls.push(0);
  await attemptOf(await enhance(owner, boots));
  expect((await activityState(warriorRun.id))?.finished_at).toBeNull();
  expect((await activityState(mageRun.id))?.finished_at).toBeNull();

  // Espada em +4 (ataque 3, ainda sem bônus visível): a tentativa para +5 arredonda o ataque a 4.
  const sword = await weaponOf(warrior);
  if (sword === undefined) throw new Error("Espada inicial ausente.");
  await f.seedEnhancement(sword.id, 4, 8n);
  const attackBefore = await f.statOf(owner, warrior, "physicalAttack");
  const quote = await quoteOf(owner, sword.id);
  expect(quote.equipped).toEqual({ characterId: warrior, slot: "main-hand" });
  expect(quote.next).toMatchObject({ targetLevel: 5, successBps: 4_500, goldCost: "30", dustCost: "4" });

  rolls.push(0);
  const raised = await attemptOf(await enhance(owner, sword.id));
  expect(raised).toMatchObject({ success: true, levelBefore: 4, levelAfter: 5 });
  // Reconciliada até o instante do equipamento e encerrada pelo mesmo caminho de `mutateCharacter`.
  expect(await activityState(warriorRun.id)).toMatchObject({ end_reason: "stopped", released: true });
  expect((await activityState(warriorRun.id))?.finished_at).not.toBeNull();
  expect((await activityState(mageRun.id))?.finished_at).toBeNull();
  expect(await f.statOf(owner, warrior, "physicalAttack")).toBe((attackBefore ?? 0) + 1);

  // A falha também conta como mudança de equipamento (D-319): a atividade encerra antes de qualquer efeito.
  const staff = await weaponOf(mage);
  if (staff === undefined) throw new Error("Cajado inicial ausente.");
  await f.seedEnhancement(staff.id, 1, 2n);
  rolls.push(9_999);
  const failed = await attemptOf(await enhance(owner, staff.id));
  expect(failed).toMatchObject({ success: false, levelBefore: 1, levelAfter: 1 });
  expect(await activityState(mageRun.id)).toMatchObject({ end_reason: "stopped", released: true });

  // Coleta e fabricação não encerram (D-309): a maça do Clérigo muda e a coleta continua aberta.
  const mace = await weaponOf(cleric);
  if (mace === undefined) throw new Error("Maça inicial ausente.");
  rolls.push(0);
  await attemptOf(await enhance(owner, mace.id));
  expect((await activityState(gatheringId))?.finished_at).toBeNull();
  expect(await pool.query("select 1 from game.activity_participants where activity_id = $1 and released_at is null", [gatheringId]))
    .toMatchObject({ rowCount: 1 });

  // A repetição devolve a tentativa registrada, sem nova parada nem novo sorteio.
  const key = randomUUID();
  rolls.push(0);
  const sequenceBody = await quotedBody(owner, sword.id);
  const sequence = await enhanceWith(owner, sequenceBody, key);
  const calls = rollCalls;
  expect((await enhanceWith(owner, sequenceBody, key)).json()).toEqual(sequence.json());
  expect(rollCalls).toBe(calls);
  await f.expectLedgerMatchesBalances(owner.id);
}, 30_000);

test("a reciclagem manual mostra a prévia, devolve 50% do pó investido nos sucessos e sobrevive à repetição", async () => {
  const owner = await f.newAccount();
  const other = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  await f.setLevel(warrior, 6);
  await f.grant(owner.id, { equipmentGrants: [
    "training-boots", "training-boots", { definitionId: "iron-cap", rarity: "uncommon" }, { definitionId: "iron-axe", rarity: "rare" },
  ] });
  await f.grant(other.id, { equipmentGrants: ["training-boots"] });
  const [boots, spareBoots] = await f.freeIds(owner, "training-boots");
  const [cap] = await f.freeIds(owner, "iron-cap");
  const [axe] = await f.freeIds(owner, "iron-axe");
  const [foreign] = await f.freeIds(other, "training-boots");
  const sword = (await f.inventoryOf(owner)).equipment.find(({ equipped }) => equipped !== null)?.id;
  if (boots === undefined || spareBoots === undefined || cap === undefined || axe === undefined || foreign === undefined || sword === undefined) {
    throw new Error("Equipamentos ausentes.");
  }

  // +1 (2 de pó) e +2 (2 de pó): 4 investidos em sucessos. A falha seguinte (+3) consome pó mas não entra na devolução.
  await fund(owner, 1_000n, 40n);
  rolls.push(0, 8_499, 9_999);
  for (let attempt = 0; attempt < 3; attempt += 1) await attemptOf(await enhance(owner, boots));
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 2, enhancement_invested_dust: "4" });
  const dustAfterEnhancing = await f.stackOf(owner, dust);
  expect(dustAfterEnhancing).toBe(40n - 2n - 2n - 3n);

  const missing = await f.newId();
  const selection = ofItems([boots, spareBoots, cap, axe, sword, missing, foreign]);
  const shown = await previewOf(owner, selection);
  expect(shown.rulesVersion).toBe(regionTwoRecyclingRules.version);
  expect(shown.batchLimit).toBe(recyclingBatchLimit);
  expect(shown.ineligible).toEqual([
    { equipmentId: sword, reason: "equipped" }, { equipmentId: missing, reason: "not-found" }, { equipmentId: foreign, reason: "not-found" },
  ]);
  // Patamar 1: Comum 3 e Incomum 6; patamar 2 multiplica por 3 (Raro 12 × 3 = 36); mais metade do pó investido (4 → 2).
  expect(shown.items.map(({ equipmentId, baseDust, returnedDust, dust: total, enhancementLevel }) => ({ equipmentId, baseDust, returnedDust, total, enhancementLevel }))).toEqual([
    { equipmentId: boots, baseDust: "3", returnedDust: "2", total: "5", enhancementLevel: 2 },
    { equipmentId: spareBoots, baseDust: "3", returnedDust: "0", total: "3", enhancementLevel: 0 },
    { equipmentId: cap, baseDust: "6", returnedDust: "0", total: "6", enhancementLevel: 0 },
    { equipmentId: axe, baseDust: "36", returnedDust: "0", total: "36", enhancementLevel: 0 },
  ]);
  expect(shown.totalDust).toBe("50");
  // A prévia não altera nada.
  expect((await f.inventoryOf(owner)).equipment).toHaveLength(5);
  expect(await f.stackOf(owner, dust)).toBe(dustAfterEnhancing);

  const ids = [boots, spareBoots, cap, axe];
  const key = randomUUID();
  const confirmed = await confirm(owner, { equipmentIds: ids, expectedTotalDust: "50" }, key);
  expect(confirmed.statusCode).toBe(200);
  const result = recyclingResult.parse(confirmed.json());
  expect(result.totalDust).toBe("50");
  expect(result.items).toEqual(ids.toSorted().map((equipmentId) => ({
    equipmentId, dust: { [boots]: "5", [spareBoots]: "3", [cap]: "6", [axe]: "36" }[equipmentId],
  })));
  expect(await f.stackOf(owner, dust)).toBe(dustAfterEnhancing + 50n);
  expect((await f.inventoryOf(owner)).equipment.map(({ id }) => id)).toEqual([sword]);
  expect(await f.goldOf(owner)).toBe(1_000n - 5n - 8n - 12n);

  const tombstones = await pool.query(`select equipment_id, reason, definition_id, rarity, enhancement_level, enhancement_invested_dust::text as invested, dust_returned::text as dust
    from game.equipment_destructions where account_id = $1 order by definition_id, equipment_id`, [owner.id]);
  expect(tombstones.rows.find(({ equipment_id }) => equipment_id === boots)).toEqual({
    equipment_id: boots, reason: "recycle", definition_id: "training-boots", rarity: "common", enhancement_level: 2, invested: "4", dust: "5",
  });
  expect(tombstones.rows).toHaveLength(4);
  const movements = await pool.query(`select m.kind, m.equipment_id from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id
    where o.account_id = $1 and o.kind = 'recycle' order by m.kind, m.equipment_id`, [owner.id]);
  expect(movements.rows.filter(({ kind }) => kind === "destroy").map(({ equipment_id }) => equipment_id).sort()).toEqual(ids.toSorted());
  expect(movements.rows.filter(({ kind }) => kind === "stack")).toHaveLength(1);

  // O histórico das tentativas sobrevive à reciclagem da instância.
  expect((await pool.query("select count(*)::int as total from game.enhancement_attempts where equipment_id = $1", [boots])).rows)
    .toEqual([{ total: 3 }]);

  // A repetição devolve o mesmo resultado sem novo crédito; a chave com outro corpo é recusada.
  const repeated = await confirm(owner, { equipmentIds: ids.toReversed(), expectedTotalDust: "50" }, key);
  expect(repeated.statusCode).toBe(200);
  expect(repeated.json()).toEqual(confirmed.json());
  expect(await f.stackOf(owner, dust)).toBe(dustAfterEnhancing + 50n);
  expect((await confirm(owner, { equipmentIds: [boots], expectedTotalDust: "5" }, key)).statusCode).toBe(409);
  // Sem a instância, o item some da prévia e da cotação, mas a tentativa já registrada continua repetível.
  expect((await f.get(owner, `${enhanceUrl}/${boots}`)).statusCode).toBe(404);
  await f.expectLedgerMatchesBalances(owner.id);
  await f.expectLedgerMatchesBalances(other.id);
}, 30_000);

test("a confirmação revalida cada item e recusa o lote inteiro se algo mudou desde a prévia", async () => {
  const owner = await f.newAccount();
  const other = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  await f.setLevel(warrior, 3);
  await f.grant(owner.id, { equipmentGrants: ["training-boots", "training-boots", "iron-cap"] });
  await f.grant(other.id, { equipmentGrants: ["training-boots"] });
  await fund(owner, 100n, 20n);
  const [boots, spare] = await f.freeIds(owner, "training-boots");
  const [cap] = await f.freeIds(owner, "iron-cap");
  const [foreign] = await f.freeIds(other, "training-boots");
  if (boots === undefined || spare === undefined || cap === undefined || foreign === undefined) throw new Error("Equipamentos ausentes.");
  const ids = [boots, spare, cap];
  const recycles = () => operationCount(owner.id, "recycle");
  const intact = async () => expect((await f.freeIds(owner, "training-boots")).length + (await f.freeIds(owner, "iron-cap")).length).toBe(3);
  const dustBefore = await f.stackOf(owner, dust);

  // Equipado entre a prévia e a confirmação.
  expect((await previewOf(owner, ofItems(ids))).totalDust).toBe("9");
  expect((await f.equip(owner, warrior, "feet", boots)).statusCode).toBe(204);
  const equipped = await confirm(owner, { equipmentIds: ids, expectedTotalDust: "9" });
  expect(equipped.statusCode).toBe(409);
  expect(equipped.json()).toMatchObject({ message: expect.stringContaining("em uso") });
  expect((await f.inventoryOf(owner)).equipment.filter(({ definitionId }) => definitionId !== "training-sword")).toHaveLength(3);
  expect(await f.stackOf(owner, dust)).toBe(dustBefore);
  expect(await recycles()).toBe(0);
  expect((await f.unequip(owner, warrior, "feet")).statusCode).toBe(204);
  await intact();

  // Aprimorado depois da prévia: o pó muda e o valor confirmado deixa de valer.
  rolls.push(0);
  await attemptOf(await enhance(owner, boots));
  const stale = await confirm(owner, { equipmentIds: [boots, cap], expectedTotalDust: "6" });
  expect(stale.statusCode).toBe(409);
  expect(stale.json()).toMatchObject({ message: expect.stringContaining("prévia") });

  // Item de outra conta, item inexistente e valor diferente da prévia recusam sem tocar o restante.
  expect((await confirm(owner, { equipmentIds: [cap, foreign], expectedTotalDust: "6" })).statusCode).toBe(404);
  expect((await confirm(owner, { equipmentIds: [cap, await f.newId()], expectedTotalDust: "6" })).statusCode).toBe(404);
  expect((await confirm(owner, { equipmentIds: [cap], expectedTotalDust: "7" })).statusCode).toBe(409);
  expect(await recycles()).toBe(0);
  expect((await f.freeIds(other, "training-boots"))).toEqual([foreign]);
  expect(await f.stackOf(other, dust)).toBe(0n);

  // Entradas inválidas.
  expect((await confirm(owner, { equipmentIds: [cap, cap], expectedTotalDust: "6" })).statusCode).toBe(400);
  expect((await confirm(owner, { equipmentIds: [], expectedTotalDust: "0" })).statusCode).toBe(400);
  expect((await confirm(owner, { equipmentIds: [cap], expectedTotalDust: "06" })).statusCode).toBe(400);
  expect((await confirm(owner, { equipmentIds: [cap] })).statusCode).toBe(400);
  expect((await confirm(owner, { equipmentIds: [cap], expectedTotalDust: "6" }, null)).statusCode).toBe(400);
  expect((await confirm(owner, { equipmentIds: Array.from({ length: recyclingBatchLimit + 1 }, (_, index) => fakeId(index)), expectedTotalDust: "1" })).statusCode).toBe(400);
  expect((await preview(owner, { kind: "items", equipmentIds: [] })).statusCode).toBe(400);
  expect((await preview(owner, { kind: "unknown" })).statusCode).toBe(400);
  await f.expectLedgerMatchesBalances(owner.id);
}, 30_000);

test("regras salvas: CRUD validado, limite por conta, criação idempotente e isolamento entre contas", async () => {
  const owner = await f.newAccount();
  const other = await f.newAccount();
  const rulesUrl = `${recycleUrl}/rules`;
  const criteria = { maxRarity: "common", maxMinimumLevel: 5, includeEnhanced: false };

  expect((await f.get(owner, rulesUrl)).json()).toEqual({ rules: [], limit: recyclingRuleLimit });
  const key = randomUUID();
  const created = await f.post(owner, rulesUrl, { name: "  Comuns  ", rule: criteria }, key);
  expect(created.statusCode).toBe(201);
  const saved = recyclingRule.parse(created.json());
  expect(saved).toMatchObject({ name: "Comuns", rule: criteria });
  const repeated = await f.post(owner, rulesUrl, { name: "Comuns", rule: criteria }, key);
  expect(repeated.statusCode).toBe(201);
  expect(repeated.json()).toEqual(created.json());
  expect((await f.post(owner, rulesUrl, { name: "Outra", rule: criteria }, key)).statusCode).toBe(409);
  expect((await f.post(owner, rulesUrl, { name: "Comuns", rule: { ...criteria, slot: "head" } }, key)).statusCode).toBe(409);
  expect(recyclingRuleList.parse((await f.get(owner, rulesUrl)).json()).rules).toHaveLength(1);

  for (const body of [
    { name: "x", rule: { ...criteria, maxMinimumLevel: 0 } }, { name: "x", rule: { ...criteria, maxRarity: "mythic" } },
    { name: "", rule: criteria }, { name: "x", rule: { ...criteria, slot: "tail" } }, { name: "x", rule: { ...criteria, extra: 1 } },
    { name: "x", rule: { maxRarity: "common", maxMinimumLevel: 5 } }, { name: "x" }, { rule: criteria },
    { name: "x".repeat(41), rule: criteria },
  ]) expect((await f.post(owner, rulesUrl, body)).statusCode).toBe(400);
  expect((await f.post(owner, rulesUrl, { name: "Sem chave", rule: criteria }, null)).statusCode).toBe(400);

  const updated = await api().inject({
    method: "PUT", url: `${rulesUrl}/${saved.id}`, headers: owner.headers,
    payload: { name: "Cabeças", rule: { maxRarity: "uncommon", maxMinimumLevel: 8, slot: "head", includeEnhanced: true } },
  });
  expect(updated.statusCode).toBe(200);
  expect(recyclingRule.parse(updated.json())).toMatchObject({ id: saved.id, name: "Cabeças", rule: { maxRarity: "uncommon", maxMinimumLevel: 8, slot: "head", includeEnhanced: true } });
  const cleared = await api().inject({ method: "PUT", url: `${rulesUrl}/${saved.id}`, headers: owner.headers, payload: { name: "Cabeças", rule: criteria } });
  expect(recyclingRule.parse(cleared.json()).rule).toEqual(criteria);

  expect((await f.get(other, rulesUrl)).json()).toEqual({ rules: [], limit: recyclingRuleLimit });
  expect((await api().inject({ method: "PUT", url: `${rulesUrl}/${saved.id}`, headers: other.headers, payload: { name: "x", rule: criteria } })).statusCode).toBe(404);
  expect((await api().inject({ method: "DELETE", url: `${rulesUrl}/${saved.id}`, headers: other.headers })).statusCode).toBe(404);
  expect((await preview(other, { kind: "saved-rule", ruleId: saved.id })).statusCode).toBe(404);

  // Limite experimental por conta, conferido sob o lock: criações simultâneas também respeitam o teto.
  const attempts = await Promise.all(Array.from({ length: recyclingRuleLimit + 3 }, (_, index) =>
    f.post(owner, rulesUrl, { name: `Regra ${index}`, rule: criteria })));
  expect(attempts.filter(({ statusCode }) => statusCode === 201)).toHaveLength(recyclingRuleLimit - 1);
  expect(attempts.filter(({ statusCode }) => statusCode === 409)).toHaveLength(4);
  expect(recyclingRuleList.parse((await f.get(owner, rulesUrl)).json()).rules).toHaveLength(recyclingRuleLimit);

  const deleted = await api().inject({ method: "DELETE", url: `${rulesUrl}/${saved.id}`, headers: owner.headers });
  expect(deleted.statusCode).toBe(204);
  expect((await api().inject({ method: "DELETE", url: `${rulesUrl}/${saved.id}`, headers: owner.headers })).statusCode).toBe(404);
  expect((await f.post(owner, rulesUrl, { name: "Depois de excluir", rule: criteria })).statusCode).toBe(201);
}, 30_000);

test("a regra seleciona só o que casa, exclui equipados e aprimorados por padrão e a confirmação a revalida", async () => {
  const owner = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  await f.setLevel(warrior, 6);
  await f.grant(owner.id, { equipmentGrants: [
    "training-boots", "training-boots", "training-boots", { definitionId: "iron-cap", rarity: "uncommon" }, "copper-ring", "iron-axe",
  ] });
  const [bootsA, bootsB, enhanced] = await f.freeIds(owner, "training-boots");
  const [cap] = await f.freeIds(owner, "iron-cap");
  const [ring] = await f.freeIds(owner, "copper-ring");
  const [axe] = await f.freeIds(owner, "iron-axe");
  if (bootsA === undefined || bootsB === undefined || enhanced === undefined || cap === undefined || ring === undefined || axe === undefined) {
    throw new Error("Equipamentos ausentes.");
  }
  await f.seedEnhancement(enhanced, 1, 2n);
  expect((await f.equip(owner, warrior, "ring", ring)).statusCode).toBe(204);
  const sword = (await f.inventoryOf(owner)).equipment.find(({ definitionId }) => definitionId === "training-sword")?.id;
  if (sword === undefined) throw new Error("Espada inicial ausente.");
  const ids = (selection: Awaited<ReturnType<typeof previewOf>>) => selection.items.map(({ equipmentId }) => equipmentId).sort();

  // Comum até o nível 5: sai o Incomum, o machado de nível 6, o aprimorado e os equipados (anel e espada).
  const base = { maxRarity: "common", maxMinimumLevel: 5, includeEnhanced: false };
  const matched = await previewOf(owner, { kind: "rule", rule: base });
  expect(ids(matched)).toEqual([bootsA, bootsB].sort());
  expect(matched).toMatchObject({ ineligible: [], truncated: false, totalDust: "6" });
  expect(ids(await previewOf(owner, { kind: "rule", rule: { ...base, includeEnhanced: true } }))).toEqual([bootsA, bootsB, enhanced].sort());
  expect(ids(await previewOf(owner, { kind: "rule", rule: { ...base, maxRarity: "uncommon" } }))).toEqual([bootsA, bootsB, cap].sort());
  expect(ids(await previewOf(owner, { kind: "rule", rule: { ...base, maxMinimumLevel: 6 } }))).toEqual([bootsA, bootsB, axe].sort());
  expect(ids(await previewOf(owner, { kind: "rule", rule: { ...base, slot: "head", maxRarity: "uncommon" } }))).toEqual([cap]);
  expect(ids(await previewOf(owner, { kind: "rule", rule: { ...base, slot: "ring" } }))).toEqual([]);
  expect(ids(await previewOf(owner, { kind: "rule", rule: { ...base, maxMinimumLevel: 1 } }))).toEqual([]);

  const savedRule = recyclingRule.parse((await f.post(owner, `${recycleUrl}/rules`, { name: "Comuns", rule: base })).json());
  const bySaved = await previewOf(owner, { kind: "saved-rule", ruleId: savedRule.id });
  expect(ids(bySaved)).toEqual(ids(matched));
  expect((await preview(owner, { kind: "saved-rule", ruleId: await f.newId() })).statusCode).toBe(404);
  // Nada é reciclado sozinho: a prévia não destrói nem credita.
  expect((await f.inventoryOf(owner)).equipment).toHaveLength(7);
  expect(await f.stackOf(owner, dust)).toBe(0n);

  // A regra salva muda depois da prévia: o lote deixa de casar e é recusado inteiro.
  const rule = { kind: "saved-rule", ruleId: savedRule.id };
  await api().inject({ method: "PUT", url: `${recycleUrl}/rules/${savedRule.id}`, headers: owner.headers, payload: { name: "Cabeças", rule: { ...base, slot: "head" } } });
  const stale = await confirm(owner, { equipmentIds: ids(bySaved), rule, expectedTotalDust: bySaved.totalDust });
  expect(stale.statusCode).toBe(409);
  expect(stale.json()).toMatchObject({ message: expect.stringContaining("regra") });
  expect(await f.freeIds(owner, "training-boots")).toHaveLength(3);

  // Regra avulsa: o aprimoramento posterior tira o item da regra (que exclui aprimorados) e recusa o lote.
  const adHoc = { kind: "rule", rule: base };
  const lot = await previewOf(owner, adHoc);
  await f.seedEnhancement(bootsA, 1, 2n);
  expect((await confirm(owner, { equipmentIds: ids(lot), rule: adHoc, expectedTotalDust: lot.totalDust })).statusCode).toBe(409);
  await f.seedEnhancement(bootsA, 0, 0n);
  const ok = await confirm(owner, { equipmentIds: ids(lot), rule: adHoc, expectedTotalDust: lot.totalDust });
  expect(ok.statusCode).toBe(200);
  expect(await f.stackOf(owner, dust)).toBe(6n);
  expect(await f.freeIds(owner, "training-boots")).toEqual([enhanced]);

  // Equipado nunca casa, mesmo escolhido à mão: a espada e o anel continuam com os personagens.
  expect(await previewOf(owner, ofItems([sword, ring]))).toMatchObject({ items: [], totalDust: "0" });
  await f.expectLedgerMatchesBalances(owner.id);
}, 30_000);

test("o limite do lote vale para regras e o banco impede destruir uma instância equipada", async () => {
  const owner = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  await f.grant(owner.id, { equipmentGrants: Array.from({ length: recyclingBatchLimit + 1 }, () => "copper-ring") });
  const matched = await previewOf(owner, { kind: "rule", rule: { maxRarity: "common", maxMinimumLevel: 5, includeEnhanced: false } });
  expect(matched.items).toHaveLength(recyclingBatchLimit);
  expect(matched.truncated).toBe(true);
  expect(matched.totalDust).toBe(String(recyclingBatchLimit * 3));

  await f.setLevel(warrior, 6);
  const [ring] = await f.freeIds(owner, "copper-ring");
  if (ring === undefined) throw new Error("Anel ausente.");
  expect((await f.equip(owner, warrior, "ring", ring)).statusCode).toBe(204);
  await expect(pool.query("delete from game.equipment_instances where id = $1", [ring]))
    .rejects.toMatchObject({ code: "23503", constraint: "character_equipment_instance_owner_fk" });
}, 15000);

test("reciclar e equipar o mesmo item ao mesmo tempo resulta em exatamente um vencedor", async () => {
  const owner = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  await f.setLevel(warrior, 3);
  await f.grant(owner.id, { equipmentGrants: ["training-boots"] });
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");
  const [equipped, recycled] = await Promise.all([
    f.equip(owner, warrior, "feet", boots), confirm(owner, { equipmentIds: [boots], expectedTotalDust: "3" }),
  ]);
  const inventory = await f.inventoryOf(owner);
  if (recycled.statusCode === 200) {
    expect(equipped.statusCode).toBe(404);
    expect(inventory.equipment.some(({ id }) => id === boots)).toBe(false);
    expect(await f.stackOf(owner, dust)).toBe(3n);
  } else {
    expect([equipped.statusCode, recycled.statusCode]).toEqual([204, 409]);
    expect(inventory.equipment.find(({ id }) => id === boots)?.equipped).toMatchObject({ characterId: warrior });
    expect(await f.stackOf(owner, dust)).toBe(0n);
  }
  await f.expectLedgerMatchesBalances(owner.id);
}, 15000);

test("a tentativa confere a cotação sob o lock: nível-alvo, ouro ou pó diferentes recusam com 409 sem sorteio, débito nem efeito", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots"] });
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");
  await fund(owner, 1_000n, 50n);
  const quoted = await quotedBody(owner, boots);
  expect(quoted).toEqual({ equipmentId: boots, expectedTargetLevel: 1, expectedGoldCost: "5", expectedDustCost: "2" });

  const calls = rollCalls;
  const untouched = async () => {
    expect(rollCalls).toBe(calls);
    expect(await f.goldOf(owner)).toBe(1_000n);
    expect(await f.stackOf(owner, dust)).toBe(50n);
    expect(await instanceOf(boots)).toEqual({ enhancement_level: 0, enhancement_invested_dust: "0" });
    expect(await operationCount(owner.id, "enhance")).toBe(0);
    expect((await pool.query("select 1 from game.enhancement_attempts where account_id = $1", [owner.id])).rows).toEqual([]);
  };
  const mismatches: [string, Partial<EnhanceBody>][] = [
    ["nível-alvo maior", { expectedTargetLevel: 2 }], ["nível-alvo no máximo", { expectedTargetLevel: 10 }],
    ["ouro menor", { expectedGoldCost: "4" }], ["ouro maior", { expectedGoldCost: "6" }], ["ouro zero", { expectedGoldCost: "0" }],
    ["pó menor", { expectedDustCost: "1" }], ["pó maior", { expectedDustCost: "3" }], ["pó zero", { expectedDustCost: "0" }],
  ];
  for (const [name, change] of mismatches) {
    const response = await enhanceWith(owner, { ...quoted, ...change });
    expect([name, response.statusCode]).toEqual([name, 409]);
    expect(response.json()).toMatchObject({ message: "A cotação mudou; confira o aprimoramento novamente." });
  }
  await untouched();

  // Com a cotação certa a tentativa sucede, e a cotação envelhecida deixa de valer: o alvo agora é +2.
  rolls.push(0);
  expect(await attemptOf(await enhanceWith(owner, quoted))).toMatchObject({ levelBefore: 0, levelAfter: 1, goldSpent: "5", dustSpent: "2" });
  const spent = rollCalls;
  const outdated = await enhanceWith(owner, quoted);
  expect(outdated.statusCode).toBe(409);
  expect(outdated.json()).toMatchObject({ message: "A cotação mudou; confira o aprimoramento novamente." });
  expect(rollCalls).toBe(spent);
  expect(await f.goldOf(owner)).toBe(995n);
  expect(await f.stackOf(owner, dust)).toBe(48n);
  expect(await operationCount(owner.id, "enhance")).toBe(1);
  // A recusa não deixou a chave reservada: a mesma chave com a cotação atualizada sucede.
  const key = randomUUID();
  expect((await enhanceWith(owner, quoted, key)).statusCode).toBe(409);
  rolls.push(0);
  expect((await enhanceWith(owner, await quotedBody(owner, boots), key)).statusCode).toBe(201);
  expect(await operationCount(owner.id, "enhance")).toBe(2);
  await f.expectLedgerMatchesBalances(owner.id);
}, 20_000);

test("a cotação desatualizada de um item equipado é recusada antes de encerrar a expedição e de sortear", async () => {
  const owner = await f.newAccount();
  const warrior = await f.newCharacter(owner, "warrior", 1);
  await fund(owner, 1_000n, 50n);
  const run = await api().get(ActivitiesService).start(owner.id, {
    characterId: warrior, runnerId: fixtureRunner.id, operationKey: randomUUID(), reserved: [],
  });
  now += 5 * minuteMs;
  const sword = (await f.inventoryOf(owner)).equipment.find(({ equipped }) => equipped?.characterId === warrior);
  if (sword === undefined) throw new Error("Espada inicial ausente.");
  const finishedAt = async () => (await pool.query<{ finished_at: Date | null }>("select finished_at from game.activities where id = $1", [run.id])).rows[0]?.finished_at;
  const quoted = await quotedBody(owner, sword.id);
  expect(quoted.expectedTargetLevel).toBe(1);

  const calls = rollCalls;
  for (const change of [{ expectedTargetLevel: 2 }, { expectedGoldCost: "6" }, { expectedDustCost: "9" }]) {
    expect((await enhanceWith(owner, { ...quoted, ...change })).statusCode).toBe(409);
  }
  // Nada aconteceu: a expedição segue aberta, sem sorteio, débito ou tentativa.
  expect(await finishedAt()).toBeNull();
  expect(rollCalls).toBe(calls);
  expect(await f.goldOf(owner)).toBe(1_000n);
  expect(await f.stackOf(owner, dust)).toBe(50n);
  expect(await operationCount(owner.id, "enhance")).toBe(0);

  rolls.push(0);
  expect((await enhanceWith(owner, quoted)).statusCode).toBe(201);
  expect(await finishedAt()).not.toBeNull();
  await f.expectLedgerMatchesBalances(owner.id);
}, 20_000);

test("a instância guarda a versão das regras que definiu o bônus: nula em +0, gravada no sucesso, preservada na falha e fixa por versão", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots"] });
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");
  await fund(owner, 1_000n, 50n);
  const versionOf = async () => (await pool.query<{ version: string | null }>(
    "select enhancement_rules_version as version from game.equipment_instances where id = $1", [boots])).rows[0]?.version;
  const attempts = () => pool.query("select 1 from game.enhancement_attempts where equipment_id = $1", [boots]);

  expect(await versionOf()).toBeNull();
  // +1 tem 100%; a falha vem de +2 em diante. Sem nível ganho a versão segue nula: uma falha em +0 não grava nada.
  rolls.push(0);
  await attemptOf(await enhance(owner, boots));
  expect(await versionOf()).toBe(regionTwoEnhancementRules.version);
  rolls.push(9_999);
  expect(await attemptOf(await enhance(owner, boots))).toMatchObject({ success: false, levelAfter: 1 });
  expect(await versionOf()).toBe(regionTwoEnhancementRules.version);
  rolls.push(0);
  await attemptOf(await enhance(owner, boots));
  expect(await instanceOf(boots)).toEqual({ enhancement_level: 2, enhancement_invested_dust: "4" });
  expect(await versionOf()).toBe(regionTwoEnhancementRules.version);
  expect((await attempts()).rowCount).toBe(3);

  // A versão é detalhe interno: o inventário publica o nível e os atributos, não a versão.
  const listed = (await f.get(owner, "/inventory")).json();
  expect(listed.equipment.find(({ id }: { id: string }) => id === boots)).not.toHaveProperty("enhancementRulesVersion");

  // Hipótese experimental: uma instância aprimorada por outra versão das regras não é aprimorada pelas atuais e, sem
  // essas regras no servidor, não tem atributos resolvidos (fica indisponível no inventário, ainda reciclável).
  const retired = "enhancement-0.0.1-retired";
  await pool.query("update game.equipment_instances set enhancement_rules_version = $2 where id = $1", [boots, retired]);
  const calls = rollCalls;
  const before = [await f.goldOf(owner), await f.stackOf(owner, dust)];
  const quote = await f.get(owner, `${enhanceUrl}/${boots}`);
  expect(quote.statusCode).toBe(409);
  expect(quote.json()).toMatchObject({ message: expect.stringContaining("regras anteriores") });
  const refused = await enhanceWith(owner, { equipmentId: boots, expectedTargetLevel: 3, expectedGoldCost: "12", expectedDustCost: "3" });
  expect(refused.statusCode).toBe(409);
  expect(refused.json()).toMatchObject({ message: expect.stringContaining("regras anteriores") });
  expect(rollCalls).toBe(calls);
  expect([await f.goldOf(owner), await f.stackOf(owner, dust)]).toEqual(before);
  expect((await attempts()).rowCount).toBe(3);
  const inventory = await f.inventoryOf(owner);
  expect(inventory.equipment.some(({ id }) => id === boots)).toBe(false);
  expect(inventory.unavailableEquipment.map(({ id }) => id)).toEqual([boots]);
  expect(await previewOf(owner, ofItems([boots]))).toMatchObject({ items: [{ equipmentId: boots, enhancementLevel: 2, returnedDust: "2" }] });

  // As regras `.1` têm os mesmos números das atuais (`.2` só troca o catálogo de inventário): a instância volta a ser
  // aprimorável e o sucesso regrava a versão atual.
  await pool.query("update game.equipment_instances set enhancement_rules_version = $2 where id = $1", [boots, enhancementRules.version]);
  rolls.push(0);
  expect(await attemptOf(await enhance(owner, boots))).toMatchObject({ levelBefore: 2, levelAfter: 3 });
  expect(await versionOf()).toBe(regionTwoEnhancementRules.version);
  await f.expectLedgerMatchesBalances(owner.id);
}, 20_000);

test("repetir a chave de uma tentativa depois de reciclar o item devolve o resultado original, sem efeito novo", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots"] });
  const [boots] = await f.freeIds(owner, "training-boots");
  if (boots === undefined) throw new Error("Botas ausentes.");
  await fund(owner, 100n, 20n);

  const key = randomUUID();
  rolls.push(0);
  const body = await quotedBody(owner, boots);
  const original = await enhanceWith(owner, body, key);
  expect(original.statusCode).toBe(201);
  const dustBeforeRecycling = await f.stackOf(owner, dust);
  const recycled = await confirm(owner, { equipmentIds: [boots], expectedTotalDust: "4" });
  expect(recycled.statusCode).toBe(200);
  expect(recyclingResult.parse(recycled.json()).totalDust).toBe("4");
  expect(await f.freeIds(owner, "training-boots")).toEqual([]);

  const calls = rollCalls;
  const gold = await f.goldOf(owner);
  const dustNow = await f.stackOf(owner, dust);
  expect(dustNow).toBe(dustBeforeRecycling + 4n);
  const replay = await enhanceWith(owner, body, key);
  expect(replay.statusCode).toBe(201);
  expect(replay.json()).toEqual(original.json());
  expect(rollCalls).toBe(calls);
  expect(await f.goldOf(owner)).toBe(gold);
  expect(await f.stackOf(owner, dust)).toBe(dustNow);
  expect(await operationCount(owner.id, "enhance")).toBe(1);
  expect((await pool.query("select 1 from game.equipment_instances where id = $1", [boots])).rows).toEqual([]);
  // Uma chave nova para o item que já não existe é recusada, e o corpo diferente com a chave antiga também.
  expect((await enhanceWith(owner, body)).statusCode).toBe(404);
  expect((await enhanceWith(owner, { ...body, expectedGoldCost: "6" }, key)).statusCode).toBe(409);
  expect(rollCalls).toBe(calls);
  await f.expectLedgerMatchesBalances(owner.id);
}, 20_000);

test("a reconciliação do histórico de equipamentos acusa tombamento ausente, movimento sem instância e pó investido divergente", async () => {
  const owner = await f.newAccount();
  await f.grant(owner.id, { equipmentGrants: ["training-boots", "training-boots"] });
  const [boots, spare] = await f.freeIds(owner, "training-boots");
  if (boots === undefined || spare === undefined) throw new Error("Botas ausentes.");
  await fund(owner, 100n, 30n);
  rolls.push(0);
  await attemptOf(await enhance(owner, boots));
  await f.expectLedgerMatchesBalances(owner.id);
  expect((await confirm(owner, { equipmentIds: [spare], expectedTotalDust: "3" })).statusCode).toBe(200);
  await f.expectLedgerMatchesBalances(owner.id);

  // Pó investido diferente da soma dos sucessos.
  await pool.query("update game.equipment_instances set enhancement_invested_dust = enhancement_invested_dust + 1 where id = $1", [boots]);
  await expect(f.expectLedgerMatchesBalances(owner.id)).rejects.toThrow();
  await pool.query("update game.equipment_instances set enhancement_invested_dust = enhancement_invested_dust - 1 where id = $1", [boots]);
  await f.expectLedgerMatchesBalances(owner.id);

  // Movimento `destroy` sem a linha da instância destruída, e linha destruída sem movimento.
  const tombstone = await pool.query("delete from game.equipment_destructions where equipment_id = $1 returning *", [spare]);
  await expect(f.expectEquipmentHistoryConsistent(owner.id)).rejects.toThrow();
  const [row] = tombstone.rows;
  await pool.query(
    `insert into game.equipment_destructions (equipment_id, account_id, operation_id, reason, definition_id, definition_version, rarity,
      enhancement_level, enhancement_invested_dust, dust_returned, gold_received, destroyed_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
    [row.equipment_id, row.account_id, row.operation_id, row.reason, row.definition_id, row.definition_version, row.rarity,
      row.enhancement_level, row.enhancement_invested_dust, row.dust_returned, row.gold_received, row.destroyed_at],
  );
  await f.expectEquipmentHistoryConsistent(owner.id);
  await pool.query("delete from game.inventory_movements where kind = 'destroy' and equipment_id = $1", [spare]);
  await expect(f.expectEquipmentHistoryConsistent(owner.id)).rejects.toThrow();
}, 20_000);
