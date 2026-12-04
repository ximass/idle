import { randomBytes, randomUUID } from "node:crypto";
import {
  activity as activityDto, activityList, characterProfessions, craftingQuote, inventory as inventoryDto, offlineReport, professionCatalog,
} from "@medieval-rpg/contracts";
import { currentInventoryContent, greenFields, professionsContent, starterWeapons } from "@medieval-rpg/game-content";
import { advanceGatheringActivity, professionExperienceForLevel, professionProgress, startGatheringActivity } from "@medieval-rpg/game-engine";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import { craftingRunner, createProfessionRunners, gatheringRunner } from "../src/activities/profession-runner.js";
import { greenFieldsRunner } from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { DatabaseService } from "../src/db/database.service.js";
import { activityDurationMs } from "../src/db/schema.js";
import { applyAssetChanges } from "../src/economy/asset-changes.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 10, 30);
const hourMs = 3_600_000;
const idSchema = z.object({ id: z.uuidv7() });
const curve = professionsContent.experienceCurve;
let now = epoch;
let authAddress = 1;
let app: Awaited<ReturnType<typeof createApp>> | undefined;

// Um segundo executor de fabricação com a reserva adulterada: a liquidação deve recusar o lote sem efeitos.
const faultyCraftingRunner: typeof craftingRunner = {
  ...craftingRunner,
  id: "crafting:test-faulty",
  advance(input) {
    const batch = craftingRunner.advance(input);
    return { ...batch, profession: { ...batch.profession, reserved: { stacks: [], gold: 0n } } };
  },
};

function api() {
  if (app === undefined) throw new Error("API de teste indisponível.");
  return app;
}

async function newAccount() {
  const remoteAddress = `127.0.1.${authAddress++}`;
  const payload = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
  const register = await api().inject({ method: "POST", url: "/auth/register", payload, remoteAddress });
  expect(register.statusCode).toBe(201);
  const login = await api().inject({ method: "POST", url: "/auth/login", payload: loginCredentials(payload), remoteAddress });
  const { accessToken } = z.object({ accessToken: z.string() }).parse(login.json());
  return { id: idSchema.parse(register.json()).id, headers: { authorization: `Bearer ${accessToken}` } };
}

type Owner = Awaited<ReturnType<typeof newAccount>>;

const classesBySlot = ["warrior", "mage", "cleric"] as const;

async function newCharacter(owner: Owner, slot = 1) {
  const result = await api().inject({ method: "POST", url: "/characters", headers: owner.headers,
    payload: { classId: classesBySlot[slot - 1], slot, name: `Oficio${slot}` } });
  expect(result.statusCode).toBe(201);
  return idSchema.parse(result.json()).id;
}

async function grant(accountId: string, input: Omit<Parameters<typeof applyAssetChanges>[2], "operationKey" | "reason">) {
  const key = idSchema.parse((await pool.query("select uuidv7() as id")).rows[0]).id;
  await api().get(DatabaseService).db.transaction((tx) => applyAssetChanges(tx, accountId, { ...input, operationKey: key, reason: "test-professions" }));
}

async function setExperience(characterId: string, professionId: string, experience: bigint) {
  await pool.query(`insert into game.character_professions (character_id, profession_id, experience) values ($1, $2, $3)
    on conflict (character_id, profession_id) do update set experience = excluded.experience`, [characterId, professionId, experience.toString()]);
}

/** `key` nulo omite o cabeçalho de idempotência; ausente gera uma chave nova. */
function post(owner: Owner, path: string, payload: object, key: string | null = randomUUID()) {
  return api().inject({ method: "POST", url: path, headers: { ...owner.headers, ...(key === null ? {} : { "idempotency-key": key }) }, payload });
}

const gather = (owner: Owner, characterId: string, nodeId: string, key?: string | null) =>
  post(owner, "/professions/gathering", { characterId, nodeId }, key);
const craft = (owner: Owner, characterId: string, queue: { recipeId: string; quantity: number }[], key?: string | null) =>
  post(owner, "/professions/crafting", { characterId, queue }, key);
const quoteOf = (owner: Owner, characterId: string, queue: { recipeId: string; quantity: number }[]) =>
  post(owner, "/professions/crafting/quote", { characterId, queue }, null);

/** UUID v7 válido que não pertence a nenhum registro. */
async function newId() {
  return idSchema.parse((await pool.query("select uuidv7() as id")).rows[0]).id;
}

async function started(response: Awaited<ReturnType<typeof craft>>) {
  expect(response.statusCode).toBe(201);
  return activityDto.parse(response.json());
}

async function reconcile(owner: Owner, id: string) {
  const result = await api().inject({ method: "GET", url: `/activities/${id}`, headers: owner.headers });
  expect(result.statusCode).toBe(200);
  return activityDto.parse(result.json());
}

async function stop(owner: Owner, id: string) {
  const result = await api().inject({ method: "POST", url: `/activities/${id}/stop`, headers: owner.headers });
  expect(result.statusCode).toBe(200);
  return activityDto.parse(result.json());
}

async function inventoryOf(owner: Owner) {
  const result = await api().inject({ method: "GET", url: "/inventory", headers: owner.headers });
  expect(result.statusCode).toBe(200);
  return inventoryDto.parse(result.json());
}

async function stackOf(owner: Owner, itemId: string) {
  return BigInt((await inventoryOf(owner)).stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
}

const starterIds: ReadonlySet<string> = new Set(Object.values(starterWeapons));

/** Equipamentos obtidos além das armas iniciais concedidas na criação. */
function obtained<T extends { definitionId: string }>(equipment: readonly T[]): T[] {
  return equipment.filter(({ definitionId }) => !starterIds.has(definitionId));
}

async function progressOf(owner: Owner, characterId: string) {
  const result = await api().inject({ method: "GET", url: `/characters/${characterId}/professions`, headers: owner.headers });
  expect(result.statusCode).toBe(200);
  return characterProfessions.parse(result.json());
}

async function experienceOf(characterId: string, professionId: string) {
  const row = await pool.query("select experience::text from game.character_professions where character_id = $1 and profession_id = $2",
    [characterId, professionId]);
  return BigInt(z.object({ experience: z.string() }).optional().parse(row.rows[0])?.experience ?? "0");
}

async function reservationsOf(activityId: string) {
  const stacks = await pool.query<{ item_id: string; remaining: string }>(
    "select item_id, remaining::text from game.inventory_reservations where activity_id = $1 order by item_id", [activityId]);
  const gold = await pool.query<{ reserved: string; remaining: string }>(
    "select reserved::text, remaining::text from game.activity_gold_reservations where activity_id = $1", [activityId]);
  return { stacks: stacks.rows.map(({ item_id, remaining }) => [item_id, BigInt(remaining)] as const), gold: gold.rows[0] };
}

/** Saldo e estoque de cada item reconstruídos a partir do histórico auditável da conta. */
async function ledgerOf(accountId: string) {
  const wallet = await pool.query<{ total: string | null }>(`select sum(t.amount)::text as total from game.wallet_transactions t
    join game.economy_operations o on o.id = t.operation_id where o.account_id = $1`, [accountId]);
  const stacks = await pool.query<{ item_id: string; total: string }>(`select m.item_id, sum(m.quantity)::text as total from game.inventory_movements m
    join game.economy_operations o on o.id = m.operation_id where o.account_id = $1 and m.kind = 'stack' group by m.item_id order by m.item_id`, [accountId]);
  return {
    gold: BigInt(wallet.rows[0]?.total ?? "0"),
    stacks: new Map(stacks.rows.map(({ item_id, total }) => [item_id, BigInt(total)])),
  };
}

const ring = (quantity: number) => ({ recipeId: "cast-copper-ring", quantity });

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [greenFieldsRunner, faultyCraftingRunner, gatheringRunner, craftingRunner], now: () => now });
  await app.init();
}, 10_000);

beforeEach(() => {
  now = epoch;
});

afterAll(async () => {
  try { await app?.close(); } finally { await pool.end(); }
});

test("o catálogo expõe nós, receitas e se a conta conhece cada receita; exige sessão", async () => {
  const owner = await newAccount();
  expect((await api().inject({ method: "GET", url: "/professions" })).statusCode).toBe(401);
  const response = await api().inject({ method: "GET", url: "/professions", headers: owner.headers });
  expect(response.statusCode).toBe(200);
  expect(response.headers["cache-control"]).toBe("no-store");
  const catalog = professionCatalog.parse(response.json());
  expect(catalog).toMatchObject({
    version: professionsContent.version, activityLimitMs: activityDurationMs, maxQueueEntries: professionsContent.rules.maxQueueEntries,
  });
  expect(catalog.nodes).toHaveLength(professionsContent.gatheringNodes.length);
  expect(catalog.recipes).toHaveLength(professionsContent.recipes.length);
  for (const recipe of catalog.recipes) expect(recipe.known).toBe(recipe.unlock.kind === "starter");
  expect(catalog.recipes.find(({ id }) => id === "forge-iron-greaves")).toMatchObject({
    professionId: "blacksmithing", unlock: { kind: "level", level: 5 }, goldCost: "25", known: false,
    product: { kind: "equipment", definitionId: "iron-greaves", rarity: "uncommon" },
    ingredients: [{ itemId: "iron-ingot", quantity: 4 }],
  });
  expect(JSON.stringify(catalog)).not.toContain("seed");
});

test("a XP profissional é individual: dois personagens evoluem separadamente e o nível de combate não muda", async () => {
  const owner = await newAccount();
  const [miner, lumberjack] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  expect((await progressOf(owner, miner)).professions.map(({ professionId }) => professionId)).toEqual(
    ["mining", "woodcutting", "herbalism", "blacksmithing", "carpentry", "tailoring", "jewelcrafting", "alchemy"]);
  const mining = await started(await gather(owner, miner, "green-fields:copper-vein"));
  const woodcutting = await started(await gather(owner, lumberjack, "green-fields:pine-grove"));
  expect(mining).toMatchObject({ kind: "gathering", locationId: null, profession: { kind: "gathering", nodeId: "green-fields:copper-vein", professionId: "mining" } });
  expect(woodcutting.profession).toMatchObject({ kind: "gathering", professionId: "woodcutting" });

  // O ciclo que termina exatamente no corte só conta depois dele: 20 ciclos de 4 XP em 10 min e 10 s.
  now += 610_000;
  expect(await reconcile(owner, mining.id)).toMatchObject({ processedMs: 610_000, finishedAt: null, result: { profession: { cycles: 20 } } });
  await reconcile(owner, woodcutting.id);
  const first = await progressOf(owner, miner);
  expect(first.professions.find(({ professionId }) => professionId === "mining")).toEqual({
    professionId: "mining", kind: "gathering", level: 1, experience: "80", experienceIntoLevel: "80", experienceToNextLevel: "85",
  });
  expect(first.professions.find(({ professionId }) => professionId === "woodcutting")).toMatchObject({ experience: "0" });
  const second = await progressOf(owner, lumberjack);
  expect(second.professions.find(({ professionId }) => professionId === "woodcutting")).toMatchObject({ experience: "80" });
  expect(second.professions.find(({ professionId }) => professionId === "mining")).toMatchObject({ experience: "0", level: 1 });
  expect(await experienceOf(miner, "mining")).toBe(80n);
  expect(await experienceOf(lumberjack, "mining")).toBe(0n);

  const levels = await pool.query("select level, experience::text from game.characters where id = any($1)", [[miner, lumberjack]]);
  expect(levels.rows).toEqual([{ level: 1, experience: "0" }, { level: 1, experience: "0" }]);
  expect((await pool.query("select count(*)::int as n from game.character_professions where character_id = any($1)", [[miner, lumberjack]])).rows)
    .toEqual([{ n: 2 }]);
  const stock = await inventoryOf(owner);
  expect(stock.stacks).toEqual(expect.arrayContaining([{ itemId: "copper-ore", quantity: "20" }, { itemId: "pine-log", quantity: "20" }]));

  const other = await newAccount();
  expect((await api().inject({ method: "GET", url: `/characters/${miner}/professions`, headers: other.headers })).statusCode).toBe(404);
});

test("a coleta liquida produtos e XP ao longo do tempo e cortes diferentes dão o mesmo total", async () => {
  const [single, segmented] = [await newAccount(), await newAccount()];
  const [first, second] = [await newCharacter(single), await newCharacter(segmented)];
  const one = await started(await gather(single, first, "green-fields:copper-vein"));
  const many = await started(await gather(segmented, second, "green-fields:copper-vein"));

  now += hourMs;
  await reconcile(single, one.id);
  let elapsed = 0;
  for (const step of [7 * 60_000, 13 * 60_000, 1_000, 29_000, 11 * 60_000, 20 * 60_000 - 30_000, 9 * 60_000]) {
    elapsed += step;
    now = epoch + elapsed;
    expect((await reconcile(segmented, many.id)).processedMs).toBe(elapsed);
  }
  expect(elapsed).toBe(hourMs);
  for (const owner of [single, segmented]) {
    expect(await stackOf(owner, "copper-ore")).toBe(119n);
  }
  expect(await experienceOf(first, "mining")).toBe(476n);
  expect(await experienceOf(second, "mining")).toBe(476n);
  const { level, experienceIntoLevel } = professionProgress(476n, curve);
  expect((await progressOf(single, first)).professions[0]).toMatchObject({ level, experienceIntoLevel: experienceIntoLevel.toString() });
  expect(level).toBe(4);

  // Com sorteio: o lote segmentado precisa reproduzir uma execução contínua do motor com a mesma semente.
  const owner = await newAccount();
  const character = await newCharacter(owner);
  const base = now;
  const meadow = await started(await gather(owner, character, "green-fields:silverleaf-meadow"));
  const seed = z.object({ seed: z.string() }).parse((await pool.query("select seed from game.activities where id = $1", [meadow.id])).rows[0]).seed;
  const checkpoint = startGatheringActivity(professionsContent, {
    character: { id: character, experience: 0n }, nodeId: "green-fields:silverleaf-meadow", seed,
  });
  const expected = advanceGatheringActivity(checkpoint, professionsContent, { untilMs: 2 * hourMs, closing: false });
  elapsed = 0;
  for (const step of [17 * 60_000, 41 * 60_000 + 7, 22 * 60_000 - 7, 40 * 60_000]) {
    elapsed += step;
    now = base + elapsed;
    await reconcile(owner, meadow.id);
  }
  expect(elapsed).toBe(2 * hourMs);
  expect(expected.produced[0]?.quantity).toBeGreaterThan(BigInt(expected.cycles));
  expect(await stackOf(owner, "silverleaf")).toBe(expected.produced[0]?.quantity);
  expect(await experienceOf(character, "herbalism")).toBe(expected.experience);
  expect((await pool.query("select checkpoint from game.activities where id = $1", [meadow.id])).rows[0]).toEqual({ checkpoint: expected.checkpoint });
}, 20_000);

test("a coleta encerra no prazo de 12 h com limite de tempo e libera o personagem", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  const run = await started(await gather(owner, character, "green-fields:copper-vein"));
  expect(run.expiresAt).toEqual(new Date(epoch + activityDurationMs).toISOString());
  now = epoch + activityDurationMs + 5_000;
  const closed = await reconcile(owner, run.id);
  expect(closed).toMatchObject({
    processedMs: activityDurationMs, endReason: "time-limit", finishedAt: new Date(now).toISOString(),
    result: { profession: { cycles: 1_440, progress: [{ professionId: "mining", experience: "5760" }] } },
  });
  expect(await stackOf(owner, "copper-ore")).toBe(1_440n);
  expect((await started(await gather(owner, character, "green-fields:copper-vein"))).id).not.toBe(run.id);
}, 30_000);

const settlementsOf = async (activityId: string) =>
  (await pool.query<{ closing: boolean; to_ms: number }>(
    "select closing, to_ms::int from game.activity_settlements where activity_id = $1 order by to_ms", [activityId])).rows;

const participantsOpen = async (activityId: string) =>
  (await pool.query<{ n: number }>("select count(*)::int as n from game.activity_participants where activity_id = $1 and released_at is null", [activityId])).rows[0]?.n;

test("parar a coleta no meio do ciclo agenda o encerramento na fronteira: segue aberta, entrega o ciclo e registra a parada", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  const run = await started(await gather(owner, character, "green-fields:copper-vein"));
  now += 100_000;
  // Ciclos de 30 s: o quarto, em andamento aos 100 s, termina em 120 s e é entregue.
  const stopping = await stop(owner, run.id);
  expect(stopping).toMatchObject({
    processedMs: 100_000, stopMs: 120_000, finishedAt: null, endReason: null, result: { profession: { cycles: 3 } },
  });
  expect(await participantsOpen(run.id)).toBe(1);
  expect((await gather(owner, character, "green-fields:pine-grove")).statusCode).toBe(409);

  // Antes do instante agendado a atividade só liquida até o relógio e continua aberta.
  now += 10_000;
  expect(await reconcile(owner, run.id)).toMatchObject({ processedMs: 110_000, stopMs: 120_000, finishedAt: null, result: { profession: { cycles: 3 } } });
  now += 9_999;
  expect(await reconcile(owner, run.id)).toMatchObject({ processedMs: 119_999, stopMs: 120_000, finishedAt: null, result: { profession: { cycles: 3 } } });
  expect(await stackOf(owner, "copper-ore")).toBe(3n);
  // Pedidos repetidos mantêm o instante: não adiam nem antecipam.
  expect(await stop(owner, run.id)).toMatchObject({ processedMs: 119_999, stopMs: 120_000, finishedAt: null });
  now += 1;
  const closed = await reconcile(owner, run.id);
  expect(closed).toMatchObject({
    processedMs: 120_000, stopMs: 120_000, endReason: "stopped", finishedAt: new Date(now).toISOString(),
    result: { loot: [{ itemId: "copper-ore", quantity: "4" }], profession: { cycles: 4, progress: [{ professionId: "mining", experience: "16" }] } },
  });
  expect(await stackOf(owner, "copper-ore")).toBe(4n);
  expect((await ledgerOf(owner.id)).stacks.get("copper-ore")).toBe(4n);
  expect(await experienceOf(character, "mining")).toBe(16n);
  expect(await participantsOpen(run.id)).toBe(0);
  expect(await settlementsOf(run.id)).toEqual([
    { closing: false, to_ms: 100_000 }, { closing: false, to_ms: 110_000 }, { closing: false, to_ms: 119_999 }, { closing: true, to_ms: 120_000 },
  ]);
  expect((await pool.query("select processed_ms::int, stop_ms::int, end_reason from game.activities where id = $1", [run.id])).rows)
    .toEqual([{ processed_ms: 120_000, stop_ms: 120_000, end_reason: "stopped" }]);
  expect(await stop(owner, run.id)).toEqual(closed);
  expect(await reconcile(owner, run.id)).toEqual(closed);
  expect(await stackOf(owner, "copper-ore")).toBe(4n);
  expect((await started(await gather(owner, character, "green-fields:copper-vein"))).id).not.toBe(run.id);
});

test("um pedido de parada exatamente na fronteira encerra ali e entrega o ciclo que termina nela", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  const run = await started(await gather(owner, character, "green-fields:copper-vein"));
  now += 90_000;
  const closed = await stop(owner, run.id);
  expect(closed).toMatchObject({
    processedMs: 90_000, stopMs: 90_000, endReason: "stopped", finishedAt: new Date(now).toISOString(),
    result: { profession: { cycles: 3, progress: [{ professionId: "mining", experience: "12" }] } },
  });
  expect(await stackOf(owner, "copper-ore")).toBe(3n);
  expect(await participantsOpen(run.id)).toBe(0);

  // Parar logo após o início, ainda sem ciclo concluído, encerra no instante zero sem perder nada.
  const other = await started(await gather(owner, character, "green-fields:copper-vein"));
  expect(await stop(owner, other.id)).toMatchObject({ processedMs: 0, stopMs: 0, endReason: "stopped", result: { profession: { cycles: 0 } } });
});

test("reconciliar muito depois do instante agendado fecha no instante, não no relógio, e o resultado é o mesmo", async () => {
  const [first, second] = [await newAccount(), await newAccount()];
  const [early, late] = [await newCharacter(first), await newCharacter(second)];
  const runs = [await started(await gather(first, early, "green-fields:copper-vein")), await started(await gather(second, late, "green-fields:copper-vein"))];
  now += 100_000;
  await stop(first, runs[0]?.id ?? "");
  await stop(second, runs[1]?.id ?? "");
  now += 20_000;
  const prompt = await reconcile(first, runs[0]?.id ?? "");
  now += 5 * hourMs;
  const delayed = await reconcile(second, runs[1]?.id ?? "");
  expect(prompt).toMatchObject({ processedMs: 120_000, stopMs: 120_000, endReason: "stopped" });
  expect(delayed).toMatchObject({
    processedMs: 120_000, stopMs: 120_000, endReason: "stopped", finishedAt: new Date(now).toISOString(), result: prompt.result,
  });
  expect(await stackOf(second, "copper-ore")).toBe(4n);
  expect(await experienceOf(late, "mining")).toBe(16n);
});

test("parar e reconciliar ao mesmo tempo no meio do ciclo mantém um único instante agendado e entrega o ciclo uma vez", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  const run = await started(await gather(owner, character, "green-fields:copper-vein"));
  now += 100_000;
  const responses = await Promise.all([stop(owner, run.id), reconcile(owner, run.id), stop(owner, run.id), reconcile(owner, run.id)]);
  for (const response of responses) expect(response).toMatchObject({ stopMs: 120_000 });
  expect((await pool.query("select stop_ms::int, finished_at from game.activities where id = $1", [run.id])).rows).toEqual([{ stop_ms: 120_000, finished_at: null }]);

  now += 20_000;
  const finals = await Promise.all([reconcile(owner, run.id), stop(owner, run.id), reconcile(owner, run.id)]);
  for (const response of finals) expect(response).toMatchObject({ processedMs: 120_000, stopMs: 120_000, endReason: "stopped" });
  expect(await stackOf(owner, "copper-ore")).toBe(4n);
  expect(await experienceOf(character, "mining")).toBe(16n);
  expect((await settlementsOf(run.id)).filter(({ closing }) => closing)).toHaveLength(1);
  expect((await ledgerOf(owner.id)).stacks.get("copper-ore")).toBe(4n);
});

test("parar perto do prazo vai até o prazo, que encerra a coleta; depois do prazo não há parada a agendar", async () => {
  const owner = await newAccount();
  const [near, late] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  const nearRun = await started(await gather(owner, near, "green-fields:copper-vein"));
  const lateRun = await started(await gather(owner, late, "green-fields:copper-vein"));
  now = epoch + activityDurationMs - 10_000;
  // A próxima fronteira (1.440º ciclo) é o próprio prazo: o instante agendado é o prazo.
  expect(await stop(owner, nearRun.id)).toMatchObject({ stopMs: activityDurationMs, finishedAt: null, result: { profession: { cycles: 1_439 } } });
  now = epoch + activityDurationMs + 5_000;
  const closed = await reconcile(owner, nearRun.id);
  expect(closed).toMatchObject({
    processedMs: activityDurationMs, stopMs: activityDurationMs, endReason: "time-limit", result: { profession: { cycles: 1_440 } },
  });
  expect(await stackOf(owner, "copper-ore")).toBeGreaterThanOrEqual(1_440n);
  // Pedido depois do prazo: nada a agendar, o prazo fecha a atividade.
  expect(await stop(owner, lateRun.id)).toMatchObject({ processedMs: activityDurationMs, stopMs: null, endReason: "time-limit", result: { profession: { cycles: 1_440 } } });
}, 20_000);

test("se a próxima fronteira passa do prazo, a coleta vai até o prazo e o ciclo final incompleto não rende", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  // Ciclo de 7 s: 6.171 ciclos cabem em 12 h, e o seguinte terminaria 4 s depois do prazo.
  const oddContent = {
    ...professionsContent, version: "professions-0.0.0-odd-cycle",
    gatheringNodes: professionsContent.gatheringNodes.map((node) => (node.id === "green-fields:copper-vein" ? { ...node, cycleMs: 7_000 } : node)),
  };
  const odd = createProfessionRunners(oddContent);
  const oddApp = await createApp(url, { runners: [greenFieldsRunner, odd.gathering, odd.crafting], now: () => now });
  await oddApp.init();
  try {
    const send = (method: "GET" | "POST", path: string, payload?: object) => oddApp.inject({
      method, url: path, headers: { ...owner.headers, ...(path.startsWith("/professions") ? { "idempotency-key": randomUUID() } : {}) }, ...(payload === undefined ? {} : { payload }),
    });
    const run = await started(await send("POST", "/professions/gathering", { characterId: character, nodeId: "green-fields:copper-vein" }));
    expect(run.runnerId).toBe(odd.gathering.id);
    now = epoch + 6_171 * 7_000 + 500;
    const stopping = activityDto.parse((await send("POST", `/activities/${run.id}/stop`)).json());
    expect(stopping).toMatchObject({ stopMs: activityDurationMs, finishedAt: null, result: { profession: { cycles: 6_171 } } });
    now = epoch + activityDurationMs;
    const closed = activityDto.parse((await send("GET", `/activities/${run.id}`)).json());
    expect(closed).toMatchObject({
      processedMs: activityDurationMs, stopMs: activityDurationMs, endReason: "time-limit", result: { profession: { cycles: 6_171 } },
    });
    expect(await stackOf(owner, "copper-ore")).toBe(6_171n);
    expect(await experienceOf(character, "mining")).toBe(6_171n * 4n);
  } finally {
    await oddApp.close();
  }
}, 30_000);

test("o nível do nó é exigido só no início; nó inexistente, personagem alheio e entrada inválida são recusados", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  expect((await gather(owner, character, "green-fields:iron-outcrop")).statusCode).toBe(409);
  expect((await gather(owner, character, "green-fields:nowhere")).statusCode).toBe(404);
  expect((await gather(owner, await newId(), "green-fields:copper-vein")).statusCode).toBe(404);
  expect((await gather(owner, randomUUID(), "green-fields:copper-vein")).statusCode).toBe(400);
  expect((await gather(await newAccount(), character, "green-fields:copper-vein")).statusCode).toBe(404);
  expect((await gather(owner, character, "green-fields:copper-vein", null)).statusCode).toBe(400);
  expect((await post(owner, "/professions/gathering", { characterId: character })).statusCode).toBe(400);
  expect((await post(owner, "/professions/gathering", { characterId: character, nodeId: "green-fields:copper-vein", extra: 1 })).statusCode).toBe(400);
  expect((await pool.query("select count(*)::int as n from game.activities where account_id = $1", [owner.id])).rows).toEqual([{ n: 0 }]);

  await setExperience(character, "mining", professionExperienceForLevel(5, curve));
  const run = await started(await gather(owner, character, "green-fields:iron-outcrop"));
  now += 90_000;
  const seed = z.object({ seed: z.string() }).parse((await pool.query("select seed from game.activities where id = $1", [run.id])).rows[0]).seed;
  const expected = advanceGatheringActivity(
    startGatheringActivity(professionsContent, { character: { id: character, experience: 750n }, nodeId: "green-fields:iron-outcrop", seed }),
    professionsContent, { untilMs: 90_000, closing: false },
  );
  await reconcile(owner, run.id);
  expect(await stackOf(owner, "iron-ore")).toBe(expected.produced[0]?.quantity);
  expect(await experienceOf(character, "mining")).toBe(750n + expected.experience);
  expect(expected.experience).toBe(8n);
});

test("recusa receita desconhecida, inexistente, fila acima de 12 h, nível insuficiente e falta de estoque ou ouro sem efeitos", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await grant(owner.id, { gold: 5n, stacks: [{ itemId: "copper-ingot", quantity: 4n }, { itemId: "flax-fiber", quantity: 3n }, { itemId: "iron-ore", quantity: 30n }] });
  const before = await inventoryOf(owner);

  expect((await craft(owner, character, [{ recipeId: "brew-everything", quantity: 1 }])).statusCode).toBe(400);
  expect((await craft(owner, character, [{ recipeId: "smelt-iron-ingot", quantity: 1 }])).statusCode).toBe(409);
  // 1.800 unidades de 25 s passam de 12 h.
  expect((await craft(owner, character, [{ recipeId: "weave-linen-cloth", quantity: 1_800 }])).statusCode).toBe(400);
  expect((await craft(owner, character, [{ recipeId: "weave-linen-cloth", quantity: 1_000 }, { recipeId: "weave-linen-cloth", quantity: 800 }])).statusCode).toBe(400);
  expect((await craft(owner, character, [])).statusCode).toBe(400);
  expect((await craft(owner, character, Array.from({ length: 17 }, () => ring(1)))).statusCode).toBe(400);
  expect((await post(owner, "/professions/crafting", { characterId: character, queue: [{ recipeId: "cast-copper-ring", quantity: 0 }] })).statusCode).toBe(400);
  expect((await craft(owner, character, [ring(1)], null)).statusCode).toBe(400);
  // Sem ouro suficiente (10 por anel) e sem estoque (duas unidades de linho exigem 6 fibras).
  expect((await craft(owner, character, [ring(1)])).statusCode).toBe(409);
  expect((await craft(owner, character, [{ recipeId: "weave-linen-cloth", quantity: 2 }])).statusCode).toBe(409);

  // A receita é da conta, mas o fabricante precisa do nível: libera a receita sem dar XP ao personagem.
  await pool.query(`insert into game.account_recipes (account_id, recipe_id, source, character_id, content_version, learned_at)
    values ($1, 'smelt-iron-ingot', 'level', null, $2, now())`, [owner.id, professionsContent.version]);
  expect((await craft(owner, character, [{ recipeId: "smelt-iron-ingot", quantity: 1 }])).statusCode).toBe(409);

  expect(await inventoryOf(owner)).toEqual(before);
  expect((await pool.query("select count(*)::int as n from game.activities where account_id = $1", [owner.id])).rows).toEqual([{ n: 0 }]);
  expect((await pool.query("select count(*)::int as n from game.activity_participants where account_id = $1", [owner.id])).rows).toEqual([{ n: 0 }]);
});

test("a cotação informa duração, reserva e o disponível; o início reserva estoque e ouro da fila inteira", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 20n }] });
  const quote = craftingQuote.parse((await quoteOf(owner, character, [ring(2), ring(1)])).json());
  expect(quote).toEqual({
    queue: [{ recipeId: "cast-copper-ring", quantity: 2 }, { recipeId: "cast-copper-ring", quantity: 1 }], units: 3, durationMs: 135_000,
    reservation: { stacks: [{ itemId: "copper-ingot", quantity: "6" }], gold: "30" },
    available: { stacks: [{ itemId: "copper-ingot", quantity: "20" }], gold: "100" }, sufficient: true,
  });
  expect(craftingQuote.parse((await quoteOf(owner, character, [ring(11)])).json()).sufficient).toBe(false);
  expect((await quoteOf(owner, character, [{ recipeId: "smelt-iron-ingot", quantity: 1 }])).statusCode).toBe(409);
  expect((await quoteOf(owner, character, [{ recipeId: "weave-linen-cloth", quantity: 1_800 }])).statusCode).toBe(400);
  expect(await stackOf(owner, "copper-ingot")).toBe(20n);

  const run = await started(await craft(owner, character, [ring(2), ring(1)]));
  expect(run).toMatchObject({
    kind: "crafting", locationId: null, expiresAt: new Date(epoch + activityDurationMs).toISOString(),
    profession: {
      kind: "crafting", units: 3, completedUnits: 0, durationMs: 135_000,
      reserved: { stacks: [{ itemId: "copper-ingot", quantity: "6" }], gold: "30" },
    },
  });
  // O disponível cai no início: o reservado não pode ser usado por outra atividade nem cotado de novo.
  expect(await stackOf(owner, "copper-ingot")).toBe(14n);
  expect((await inventoryOf(owner)).gold).toBe("70");
  expect(await reservationsOf(run.id)).toEqual({ stacks: [["copper-ingot", 6n]], gold: { reserved: "30", remaining: "30" } });
  const again = craftingQuote.parse((await quoteOf(owner, character, [ring(1)])).json());
  expect(again.available).toEqual({ stacks: [{ itemId: "copper-ingot", quantity: "14" }], gold: "70" });
});

test("a conclusão parcial seguida de cancelamento devolve exatamente os insumos e o ouro não consumidos", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 20n }] });
  const run = await started(await craft(owner, character, [ring(4)]));
  expect(await stackOf(owner, "copper-ingot")).toBe(12n);
  expect((await inventoryOf(owner)).gold).toBe("60");

  // Duas unidades concluem em 90 s; a terceira está em andamento (10 s) e a quarta não começou.
  now += 100_000;
  const mid = await reconcile(owner, run.id);
  expect(mid).toMatchObject({
    finishedAt: null, result: { consumed: [{ itemId: "copper-ingot", quantity: "4" }] },
    profession: { completedUnits: 2, reserved: { stacks: [{ itemId: "copper-ingot", quantity: "4" }], gold: "20" } },
  });
  expect(await reservationsOf(run.id)).toEqual({ stacks: [["copper-ingot", 4n]], gold: { reserved: "40", remaining: "20" } });
  expect(await stackOf(owner, "copper-ingot")).toBe(12n);
  expect(obtained((await inventoryOf(owner)).equipment)).toHaveLength(2);

  const closed = await stop(owner, run.id);
  expect(closed).toMatchObject({
    processedMs: 100_000, stopMs: 100_000, endReason: "stopped", finishedAt: new Date(now).toISOString(),
    profession: { completedUnits: 2, reserved: { stacks: [], gold: "0" } },
    result: {
      experience: "0", gold: "0", equipmentGrants: ["copper-ring", "copper-ring"],
      consumed: [{ itemId: "copper-ingot", quantity: "4" }], returned: [{ itemId: "copper-ingot", quantity: "4" }],
      profession: {
        units: 2, completed: [{ recipeId: "cast-copper-ring", units: 2 }], goldConsumed: "20", goldReturned: "20",
        progress: [{ professionId: "jewelcrafting", experience: "24" }],
      },
    },
  });
  // Resultado final: 4 insumos e 20 de ouro consumidos; os 4 insumos e os 20 de ouro das unidades 3 e 4 voltaram.
  expect(await stackOf(owner, "copper-ingot")).toBe(16n);
  expect((await inventoryOf(owner)).gold).toBe("80");
  const rings = obtained((await inventoryOf(owner)).equipment);
  expect(rings).toHaveLength(2);
  expect(rings.map(({ definitionId, rarity }) => [definitionId, rarity])).toEqual([["copper-ring", "common"], ["copper-ring", "common"]]);
  expect(await experienceOf(character, "jewelcrafting")).toBe(24n);
  expect(await reservationsOf(run.id)).toEqual({ stacks: [["copper-ingot", 0n]], gold: { reserved: "40", remaining: "0" } });

  // O histórico reconstrói exatamente o saldo e o estoque finais.
  const ledger = await ledgerOf(owner.id);
  expect(ledger.gold).toBe(80n);
  expect(ledger.stacks.get("copper-ingot")).toBe(16n);
  const reasons = await pool.query<{ reason: string }>("select reason from game.economy_operations where account_id = $1 order by id", [owner.id]);
  expect(reasons.rows.map(({ reason }) => reason)).toEqual(expect.arrayContaining(["activity-reserve", "activity-settlement"]));
  const wallet = await pool.query("select gold_balance::text from game.account_wallets where account_id = $1", [owner.id]);
  expect(wallet.rows).toEqual([{ gold_balance: "80" }]);

  // Cada lote deixou uma liquidação, sem lacunas, e só a última fecha a atividade.
  const periods = (await pool.query<{ from_ms: number; to_ms: number; closing: boolean }>(
    "select from_ms::int, to_ms::int, closing from game.activity_settlements where activity_id = $1 order by from_ms", [run.id])).rows;
  expect(periods.at(-1)).toEqual({ from_ms: 100_000, to_ms: 100_000, closing: true });
  expect(periods.filter(({ closing }) => closing)).toHaveLength(1);
});

test("a fila concluída antes do prazo encerra a atividade, libera o personagem e não devolve ouro", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 6n }] });
  const run = await started(await craft(owner, character, [ring(2)]));
  now += 3 * hourMs;
  const done = await reconcile(owner, run.id);
  expect(done).toMatchObject({
    processedMs: 90_000, stopMs: 90_000, endReason: "completed", finishedAt: new Date(now).toISOString(),
    profession: { completedUnits: 2 },
    result: { returned: [], profession: { goldConsumed: "20", goldReturned: "0", units: 2 } },
  });
  const row = (await pool.query("select processed_ms::int, stop_ms::int, end_reason from game.activities where id = $1", [run.id])).rows[0];
  expect(row).toEqual({ processed_ms: 90_000, stop_ms: 90_000, end_reason: "completed" });
  expect(await stackOf(owner, "copper-ingot")).toBe(2n);
  expect((await inventoryOf(owner)).gold).toBe("80");
  const reservations = await reservationsOf(run.id);
  expect(reservations.stacks.every(([, remaining]) => remaining === 0n)).toBe(true);
  expect(reservations.gold).toMatchObject({ remaining: "0" });
  // O personagem está livre para outra atividade produtiva.
  expect((await started(await gather(owner, character, "green-fields:copper-vein"))).id).not.toBe(run.id);
  expect(await reconcile(owner, run.id)).toEqual(done);
});

test("uma fila de exatamente 12 h conclui a última unidade no prazo e fecha no corte previsto", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  // 1.728 unidades de 25 s somam 43.200.000 ms.
  await grant(owner.id, { stacks: [{ itemId: "flax-fiber", quantity: 5_184n }] });
  const queue = [{ recipeId: "weave-linen-cloth", quantity: 1_728 }];
  expect(craftingQuote.parse((await quoteOf(owner, character, queue)).json())).toMatchObject({ durationMs: activityDurationMs, sufficient: true });
  expect((await craft(owner, character, [{ recipeId: "weave-linen-cloth", quantity: 1_729 }])).statusCode).toBe(400);
  const run = await started(await craft(owner, character, queue));
  now += activityDurationMs - 1_000;
  expect(await reconcile(owner, run.id)).toMatchObject({ finishedAt: null, profession: { completedUnits: 1_727 } });
  now += 2_000;
  const done = await reconcile(owner, run.id);
  expect(done).toMatchObject({
    processedMs: activityDurationMs, endReason: "completed", stopMs: null, finishedAt: new Date(now).toISOString(),
    profession: { completedUnits: 1_728 },
    result: { loot: [{ itemId: "linen-cloth", quantity: "1728" }], consumed: [{ itemId: "flax-fiber", quantity: "5184" }], returned: [] },
  });
  expect(await stackOf(owner, "linen-cloth")).toBe(1_728n);
  expect(await stackOf(owner, "flax-fiber")).toBe(0n);
  expect(await experienceOf(character, "tailoring")).toBe(8_640n);
}, 30_000);

test("o equipamento fabricado tem a raridade fixa da receita e a definição do catálogo atual", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await setExperience(character, "blacksmithing", professionExperienceForLevel(5, curve));
  await pool.query(`insert into game.account_recipes (account_id, recipe_id, source, character_id, content_version, learned_at)
    values ($1, 'forge-iron-greaves', 'level', $2, $3, now())`, [owner.id, character, professionsContent.version]);
  await grant(owner.id, { gold: 25n, stacks: [{ itemId: "iron-ingot", quantity: 4n }] });
  const run = await started(await craft(owner, character, [{ recipeId: "forge-iron-greaves", quantity: 1 }]));
  now += 90_001;
  expect(await reconcile(owner, run.id)).toMatchObject({ endReason: "completed", result: { equipmentGrants: ["iron-greaves"] } });
  const [greaves] = obtained((await inventoryOf(owner)).equipment);
  // A concessão usa o catálogo atual, mesmo quando a receita é de uma versão anterior das profissões.
  expect(greaves).toMatchObject({ definitionId: "iron-greaves", rarity: "uncommon", definitionVersion: currentInventoryContent.version, equipped: null });
  expect((await inventoryOf(owner)).gold).toBe("0");
  expect(await experienceOf(character, "blacksmithing")).toBe(750n + 30n);
});

test("a conta aprende a receita quando um personagem atinge o nível, mas só quem tem o próprio nível fabrica", async () => {
  const owner = await newAccount();
  const [crafter, apprentice] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  // Nível 3 de Marcenaria exige 225 XP; falta 5 para a primeira serragem.
  await setExperience(crafter, "carpentry", 220n);
  await grant(owner.id, { stacks: [{ itemId: "pine-log", quantity: 2n }, { itemId: "oak-log", quantity: 4n }] });
  const catalogBefore = professionCatalog.parse((await api().inject({ method: "GET", url: "/professions", headers: owner.headers })).json());
  expect(catalogBefore.recipes.find(({ id }) => id === "saw-oak-plank")?.known).toBe(false);
  expect((await craft(owner, crafter, [{ recipeId: "saw-oak-plank", quantity: 1 }])).statusCode).toBe(409);

  const run = await started(await craft(owner, crafter, [{ recipeId: "saw-pine-plank", quantity: 1 }]));
  now += 20_001;
  const done = await reconcile(owner, run.id);
  expect(done).toMatchObject({ endReason: "completed", result: { profession: { learnedRecipes: ["saw-oak-plank"], progress: [{ professionId: "carpentry", experience: "5", levelBefore: 2, level: 3 }] } } });
  const learned = await pool.query("select recipe_id, source, character_id from game.account_recipes where account_id = $1", [owner.id]);
  expect(learned.rows).toEqual([{ recipe_id: "saw-oak-plank", source: "level", character_id: crafter }]);

  // Qualquer personagem da conta enxerga a receita, mas o aprendiz tem nível 1 em Marcenaria.
  const catalog = professionCatalog.parse((await api().inject({ method: "GET", url: "/professions", headers: owner.headers })).json());
  expect(catalog.recipes.find(({ id }) => id === "saw-oak-plank")?.known).toBe(true);
  expect(catalog.recipes.find(({ id }) => id === "craft-wooden-shield")?.known).toBe(false);
  expect((await progressOf(owner, apprentice)).professions.find(({ professionId }) => professionId === "carpentry")).toMatchObject({ level: 1 });
  expect((await quoteOf(owner, apprentice, [{ recipeId: "saw-oak-plank", quantity: 1 }])).statusCode).toBe(409);
  expect((await craft(owner, apprentice, [{ recipeId: "saw-oak-plank", quantity: 1 }])).statusCode).toBe(409);
  expect(await stackOf(owner, "oak-log")).toBe(4n);
  expect(craftingQuote.parse((await quoteOf(owner, crafter, [{ recipeId: "saw-oak-plank", quantity: 2 }])).json()).sufficient).toBe(true);

  await setExperience(apprentice, "carpentry", professionExperienceForLevel(3, curve));
  const plank = await started(await craft(owner, apprentice, [{ recipeId: "saw-oak-plank", quantity: 2 }]));
  now += 60_001;
  expect(await reconcile(owner, plank.id)).toMatchObject({ endReason: "completed", result: { loot: [{ itemId: "oak-plank", quantity: "2" }] } });
  // O mesmo nível atingido de novo não repete a aprendizagem.
  expect((await pool.query("select count(*)::int as n from game.account_recipes where account_id = $1", [owner.id])).rows).toEqual([{ n: 1 }]);
});

test("receitas de níveis já alcançados ficam conhecidas sem novo ganho de XP, inclusive pelo nível de personagem excluído", async () => {
  const owner = await newAccount();
  const [veteran, crafter] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  // Nível gravado sem liquidação (como numa versão nova do conteúdo que libera a receita em nível já atingido).
  await setExperience(veteran, "carpentry", professionExperienceForLevel(3, curve));
  const known = async () => professionCatalog.parse((await api().inject({ method: "GET", url: "/professions", headers: owner.headers })).json())
    .recipes.find(({ id }) => id === "saw-oak-plank")?.known;
  expect(await known()).toBe(true);
  expect((await pool.query("select count(*)::int as n from game.account_recipes where account_id = $1", [owner.id])).rows).toEqual([{ n: 0 }]);

  expect((await api().inject({ method: "DELETE", url: `/characters/${veteran}`, headers: owner.headers })).statusCode).toBe(204);
  expect(await known()).toBe(true);
  await setExperience(crafter, "carpentry", professionExperienceForLevel(3, curve));
  expect((await quoteOf(owner, crafter, [{ recipeId: "saw-oak-plank", quantity: 1 }])).statusCode).toBe(200);
});

test("dois inícios simultâneos disputando o mesmo estoque ou ouro não geram saldo negativo nem reserva dupla", async () => {
  const byStock = await newAccount();
  const crew = [await newCharacter(byStock, 1), await newCharacter(byStock, 2), await newCharacter(byStock, 3)];
  await grant(byStock.id, { gold: 1_000n, stacks: [{ itemId: "copper-ingot", quantity: 2n }] });
  const stockRace = await Promise.all(crew.map((characterId) => craft(byStock, characterId, [ring(1)])));
  expect(stockRace.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409, 409]);
  expect(await stackOf(byStock, "copper-ingot")).toBe(0n);
  expect((await inventoryOf(byStock)).gold).toBe("990");
  const stockActivities = (await pool.query<{ id: string }>("select id from game.activities where account_id = $1", [byStock.id])).rows;
  expect(stockActivities).toHaveLength(1);
  expect(await reservationsOf(stockActivities[0]?.id ?? "")).toEqual({ stacks: [["copper-ingot", 2n]], gold: { reserved: "10", remaining: "10" } });

  const byGold = await newAccount();
  const pair = [await newCharacter(byGold, 1), await newCharacter(byGold, 2)];
  await grant(byGold.id, { gold: 10n, stacks: [{ itemId: "copper-ingot", quantity: 20n }] });
  const goldRace = await Promise.all(pair.map((characterId) => craft(byGold, characterId, [ring(1)])));
  expect(goldRace.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  expect((await inventoryOf(byGold)).gold).toBe("0");
  expect(await stackOf(byGold, "copper-ingot")).toBe(18n);
  expect((await pool.query("select count(*)::int as n from game.activity_gold_reservations r join game.activities a on a.id = r.activity_id where a.account_id = $1", [byGold.id])).rows)
    .toEqual([{ n: 1 }]);
  for (const owner of [byStock, byGold]) {
    const ledger = await ledgerOf(owner.id);
    expect(ledger.gold).toBe(BigInt((await inventoryOf(owner)).gold));
    for (const { itemId, quantity } of (await inventoryOf(owner)).stacks) expect(ledger.stacks.get(itemId)).toBe(BigInt(quantity));
  }
});

test("o início é idempotente pela chave do cliente, inclusive sob concorrência, e a liquidação não duplica ao reprocessar", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 10n }] });
  const key = randomUUID();
  const [first, second] = await Promise.all([craft(owner, character, [ring(2)], key), craft(owner, character, [ring(2)], key)]);
  const run = await started(first);
  expect(await started(second)).toEqual(run);
  expect(await started(await craft(owner, character, [ring(2)], key))).toEqual(run);
  expect(await stackOf(owner, "copper-ingot")).toBe(6n);
  expect((await inventoryOf(owner)).gold).toBe("80");
  expect((await craft(owner, character, [ring(1)], key)).statusCode).toBe(409);
  expect((await craft(owner, character, [ring(1)])).statusCode).toBe(409);
  expect((await gather(owner, character, "green-fields:copper-vein", key)).statusCode).toBe(409);
  expect(await stackOf(owner, "copper-ingot")).toBe(6n);

  now += hourMs;
  const outcomes = await Promise.all([reconcile(owner, run.id), reconcile(owner, run.id), reconcile(owner, run.id), stop(owner, run.id)]);
  expect(outcomes.every((outcome) => outcome.endReason === "completed")).toBe(true);
  expect(outcomes[0]).toEqual(outcomes[1]);
  expect(await reconcile(owner, run.id)).toEqual(outcomes[0]);
  expect(obtained((await inventoryOf(owner)).equipment)).toHaveLength(2);
  expect(await experienceOf(character, "jewelcrafting")).toBe(24n);
  expect(await stackOf(owner, "copper-ingot")).toBe(6n);
  expect((await inventoryOf(owner)).gold).toBe("80");
  const closing = await pool.query("select count(*)::int as n from game.activity_settlements where activity_id = $1 and closing", [run.id]);
  expect(closing.rows).toEqual([{ n: 1 }]);
  expect(await ledgerOf(owner.id)).toMatchObject({ gold: 80n });
});

test("um personagem não pode ter duas atividades produtivas, de profissão ou de combate", async () => {
  const owner = await newAccount();
  const [crafter, gatherer] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 10n }] });
  const run = await started(await craft(owner, crafter, [ring(2)]));
  const before = await inventoryOf(owner);
  expect((await craft(owner, crafter, [ring(1)])).statusCode).toBe(409);
  expect((await gather(owner, crafter, "green-fields:copper-vein")).statusCode).toBe(409);
  expect((await post(owner, "/activities", { characterId: crafter, locationId: greenFields.id })).statusCode).toBe(409);
  expect(await inventoryOf(owner)).toEqual(before);

  await started(await gather(owner, gatherer, "green-fields:copper-vein"));
  expect((await craft(owner, gatherer, [ring(1)])).statusCode).toBe(409);
  expect((await post(owner, "/activities", { characterId: gatherer, locationId: greenFields.id })).statusCode).toBe(409);
  expect((await pool.query("select count(*)::int as n from game.activity_participants where account_id = $1 and released_at is null", [owner.id])).rows)
    .toEqual([{ n: 2 }]);
  // Cancelar antes de qualquer unidade concluída devolve toda a reserva.
  const cancelled = await stop(owner, run.id);
  expect(cancelled).toMatchObject({
    processedMs: 0, endReason: "stopped",
    result: { consumed: [], returned: [{ itemId: "copper-ingot", quantity: "4" }], profession: { goldConsumed: "0", goldReturned: "20", progress: [] } },
  });
  expect(await stackOf(owner, "copper-ingot")).toBe(10n);
  expect((await inventoryOf(owner)).gold).toBe("100");
  expect((await post(owner, "/activities", { characterId: crafter, locationId: greenFields.id })).statusCode).toBe(201);
});

test("a listagem expõe o tipo da atividade; cena e replay respondem 409 e o relatório inclui o resultado de profissão", async () => {
  const owner = await newAccount();
  const [crafter, gatherer] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 10n }] });
  const crafting = await started(await craft(owner, crafter, [ring(2)]));
  const gathering = await started(await gather(owner, gatherer, "green-fields:silverleaf-meadow"));
  const since = new Date(now).toISOString();
  now += 50_000;

  const listed = activityList.parse((await api().inject({ method: "GET", url: "/activities", headers: owner.headers })).json());
  expect(listed.map(({ id, kind }) => [id, kind]).sort()).toEqual([[crafting.id, "crafting"], [gathering.id, "gathering"]].sort());
  // A listagem não reconcilia: a reserva persistida segue inteira. A coleta não tem reserva.
  expect(listed.find(({ id }) => id === crafting.id)?.profession).toMatchObject({
    reserved: { stacks: [{ itemId: "copper-ingot", quantity: "4" }], gold: "20" },
  });
  expect(listed.find(({ id }) => id === gathering.id)?.profession).not.toHaveProperty("reserved");
  const detail = await reconcile(owner, crafting.id);
  expect(detail).toMatchObject({
    kind: "crafting", locationId: null,
    profession: { completedUnits: 1, reserved: { stacks: [{ itemId: "copper-ingot", quantity: "2" }], gold: "10" } },
  });
  const latest = activityList.parse((await api().inject({ method: "GET", url: "/activities/latest", headers: owner.headers })).json());
  expect(latest).toHaveLength(2);
  expect(latest.find(({ id }) => id === gathering.id)?.profession).toEqual({
    kind: "gathering", nodeId: "green-fields:silverleaf-meadow", professionId: "herbalism", completedCycles: 0, cycleMs: 30_000,
  });

  for (const id of [crafting.id, gathering.id]) {
    for (const suffix of ["scene", "replay"]) {
      const response = await api().inject({ method: "GET", url: `/activities/${id}/${suffix}`, headers: owner.headers });
      expect(response.statusCode).toBe(409);
      expect(response.json()).toMatchObject({ statusCode: 409 });
    }
  }
  expect((await api().inject({ method: "GET", url: `/activities/${await newId()}/scene`, headers: owner.headers })).statusCode).toBe(404);
  expect((await api().inject({ method: "GET", url: `/activities/${randomUUID()}/scene`, headers: owner.headers })).statusCode).toBe(400);

  // O relatório cobre [since, generatedAt): a hora do servidor precisa passar da última liquidação.
  now += 105_000;
  await reconcile(owner, gathering.id);
  await reconcile(owner, crafting.id);
  now += 1_000;
  const report = offlineReport.parse((await api().inject({ method: "GET", url: `/activities/report?since=${encodeURIComponent(since)}`, headers: owner.headers })).json());
  expect(report.characters.find(({ characterId }) => characterId === crafter)).toMatchObject({
    experience: "0", consumed: [{ itemId: "copper-ingot", quantity: "4" }], profession: { units: 2, goldConsumed: "20" },
  });
  expect(report.characters.find(({ characterId }) => characterId === gatherer)).toMatchObject({
    profession: { cycles: 5, progress: [{ professionId: "herbalism", experience: "20" }] },
  });
  // O resultado de profissão não tem tipo único: só `cycles` (coleta) e `units` (fabricação) o distinguem.
  expect(report.characters.find(({ characterId }) => characterId === crafter)?.profession?.cycles).toBeUndefined();
  expect(report.characters.find(({ characterId }) => characterId === gatherer)?.profession?.units).toBeUndefined();
}, 15_000);

test("mudanças de combate não encerram a fabricação, mas a exclusão do personagem encerra e devolve a reserva", async () => {
  const owner = await newAccount();
  const [crafter, other] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 20n }], equipmentGrants: ["training-boots"] });
  await pool.query("update game.characters set level = 2, experience = 50 where id = $1", [crafter]);
  const run = await started(await craft(owner, crafter, [ring(4)]));
  const boots = (await inventoryOf(owner)).equipment.find(({ definitionId }) => definitionId === "training-boots")?.id ?? "";

  const equip = await api().inject({ method: "PUT", url: `/characters/${crafter}/equipment/feet`,
    headers: { ...owner.headers, "idempotency-key": randomUUID() }, payload: { equipmentId: boots } });
  expect(equip.statusCode).toBe(204);
  expect((await reconcile(owner, run.id)).finishedAt).toBeNull();

  now += 100_000;
  const deletion = await api().inject({ method: "DELETE", url: `/characters/${crafter}`, headers: owner.headers });
  expect(deletion.statusCode).toBe(204);
  const closed = await reconcile(owner, run.id);
  expect(closed).toMatchObject({ endReason: "stopped", processedMs: 100_000, result: { returned: [{ itemId: "copper-ingot", quantity: "4" }], profession: { goldConsumed: "20", goldReturned: "20" } } });
  expect(await stackOf(owner, "copper-ingot")).toBe(16n);
  expect((await inventoryOf(owner)).gold).toBe("80");
  expect(obtained((await inventoryOf(owner)).equipment).filter(({ definitionId }) => definitionId === "copper-ring")).toHaveLength(2);
  expect(await reservationsOf(run.id)).toEqual({ stacks: [["copper-ingot", 0n]], gold: { reserved: "40", remaining: "0" } });
  expect((await pool.query("select count(*)::int as n from game.activity_participants where activity_id = $1 and released_at is not null", [run.id])).rows)
    .toEqual([{ n: 1 }]);
  // A XP do personagem excluído permanece registrada; ele não aparece mais na conta.
  expect(await experienceOf(crafter, "jewelcrafting")).toBe(24n);
  expect((await api().inject({ method: "GET", url: `/characters/${crafter}/professions`, headers: owner.headers })).statusCode).toBe(404);
  expect((await craft(owner, other, [ring(1)])).statusCode).toBe(201);
  const ledger = await ledgerOf(owner.id);
  expect(ledger.gold).toBe(BigInt((await inventoryOf(owner)).gold));
  expect((await inventoryOf(owner)).gold).toBe("70");
}, 15_000);

test("o relatório de um personagem que coletou e fabricou na janela soma ciclos e unidades sem tipo único", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 10n }] });
  const since = new Date(now).toISOString();

  const gathering = await started(await gather(owner, character, "green-fields:copper-vein"));
  now += 100_000;
  await stop(owner, gathering.id);
  now += 20_000;
  expect(await reconcile(owner, gathering.id)).toMatchObject({ endReason: "stopped", processedMs: 120_000 });
  const crafting = await started(await craft(owner, character, [ring(2)]));
  now += 90_001;
  expect(await reconcile(owner, crafting.id)).toMatchObject({ endReason: "completed" });
  now += 1_000;

  const response = await api().inject({ method: "GET", url: `/activities/report?since=${encodeURIComponent(since)}`, headers: owner.headers });
  expect(response.statusCode).toBe(200);
  // A API não envia um tipo para o resultado agregado: a coleta e a fabricação coexistem nele.
  const [raw] = z.object({ characters: z.array(z.object({ profession: z.record(z.string(), z.unknown()) })) }).parse(response.json()).characters;
  expect(raw?.profession).not.toHaveProperty("kind");
  const report = offlineReport.parse(response.json());
  expect(report.characters).toHaveLength(1);
  expect(report.characters[0]).toMatchObject({
    characterId: character, finishedActivities: 2,
    loot: [{ itemId: "copper-ore", quantity: "4" }], equipmentGrants: ["copper-ring", "copper-ring"],
    consumed: [{ itemId: "copper-ingot", quantity: "4" }],
    profession: {
      cycles: 4, units: 2, completed: [{ recipeId: "cast-copper-ring", units: 2 }], goldConsumed: "20", goldReturned: "0",
      progress: [{ professionId: "mining", experience: "16" }, { professionId: "jewelcrafting", experience: "24" }],
    },
  });
});

test("parar e reconciliar ao mesmo tempo no meio da fila não devolve duas vezes e o histórico fecha com o saldo", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 20n }] });
  const run = await started(await craft(owner, character, [ring(4)]));
  expect(await stackOf(owner, "copper-ingot")).toBe(12n);

  // Duas unidades concluídas, a terceira em andamento e a quarta sem começar: a fila segue aberta.
  now += 100_000;
  const [firstStop, , secondStop] = await Promise.all([stop(owner, run.id), reconcile(owner, run.id), stop(owner, run.id), reconcile(owner, run.id)]);
  expect([firstStop.endReason, secondStop.endReason]).toEqual(["stopped", "stopped"]);
  const closed = await reconcile(owner, run.id);
  expect(closed).toMatchObject({
    processedMs: 100_000, stopMs: 100_000, endReason: "stopped", finishedAt: new Date(now).toISOString(),
    profession: { completedUnits: 2, reserved: { stacks: [], gold: "0" } },
    result: {
      equipmentGrants: ["copper-ring", "copper-ring"], consumed: [{ itemId: "copper-ingot", quantity: "4" }],
      returned: [{ itemId: "copper-ingot", quantity: "4" }], profession: { units: 2, goldConsumed: "20", goldReturned: "20" },
    },
  });
  expect(await reconcile(owner, run.id)).toEqual(closed);

  // Devolução única: 20 - 8 reservados + 4 devolvidos, e 100 - 40 + 20 de ouro.
  expect(await stackOf(owner, "copper-ingot")).toBe(16n);
  expect((await inventoryOf(owner)).gold).toBe("80");
  expect(obtained((await inventoryOf(owner)).equipment)).toHaveLength(2);
  expect(await experienceOf(character, "jewelcrafting")).toBe(24n);
  expect(await reservationsOf(run.id)).toEqual({ stacks: [["copper-ingot", 0n]], gold: { reserved: "40", remaining: "0" } });
  expect((await pool.query("select count(*)::int as n from game.activity_settlements where activity_id = $1 and closing", [run.id])).rows)
    .toEqual([{ n: 1 }]);
  const ledger = await ledgerOf(owner.id);
  expect(ledger.gold).toBe(80n);
  for (const { itemId, quantity } of (await inventoryOf(owner)).stacks) expect(ledger.stacks.get(itemId)).toBe(BigInt(quantity));
  const returns = await pool.query(`select count(*)::int as n from game.inventory_movements m join game.economy_operations o on o.id = m.operation_id
    where o.account_id = $1 and m.kind = 'stack' and m.item_id = 'copper-ingot' and m.quantity = 4`, [owner.id]);
  // Uma única devolução de 4 insumos no histórico: a da liquidação que fechou a atividade.
  expect(returns.rows).toEqual([{ n: 1 }]);
});

const dismissal = "Encerre a coleta e aguarde o fim do ciclo atual antes de excluir o personagem.";

test("excluir o personagem com a coleta aberta responde 409 sem cortar o ciclo; depois do fechamento a exclusão funciona", async () => {
  const owner = await newAccount();
  const [miner, other] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  const run = await started(await gather(owner, miner, "green-fields:copper-vein"));
  now += 100_000;
  const remove = () => api().inject({ method: "DELETE", url: `/characters/${miner}`, headers: owner.headers });

  // Coleta aberta sem parada: recusa, sem agendar parada nem alterar nada.
  const refused = await remove();
  expect(refused.statusCode).toBe(409);
  expect(refused.json()).toMatchObject({ statusCode: 409, message: dismissal });
  expect((await pool.query("select stop_ms, processed_ms::int, finished_at, revision from game.activities where id = $1", [run.id])).rows)
    .toEqual([{ stop_ms: null, processed_ms: 0, finished_at: null, revision: 0 }]);
  expect((await api().inject({ method: "GET", url: `/characters/${miner}`, headers: owner.headers })).statusCode).toBe(200);

  // Parada agendada, mas o ciclo ainda não terminou: a exclusão segue recusada.
  expect(await stop(owner, run.id)).toMatchObject({ stopMs: 120_000, finishedAt: null });
  now += 10_000;
  expect((await remove()).json()).toMatchObject({ statusCode: 409, message: dismissal });
  expect(await reconcile(owner, run.id)).toMatchObject({ processedMs: 110_000, finishedAt: null, result: { profession: { cycles: 3 } } });
  expect(await participantsOpen(run.id)).toBe(1);

  // Depois do fechamento (na reconciliação posterior ao instante), o personagem pode ser excluído.
  now += 10_000;
  const closed = await reconcile(owner, run.id);
  expect(closed).toMatchObject({
    processedMs: 120_000, stopMs: 120_000, endReason: "stopped", finishedAt: new Date(now).toISOString(),
    result: { loot: [{ itemId: "copper-ore", quantity: "4" }], profession: { cycles: 4, progress: [{ professionId: "mining", experience: "16" }] } },
  });
  expect((await remove()).statusCode).toBe(204);
  expect(await stackOf(owner, "copper-ore")).toBe(4n);
  expect((await ledgerOf(owner.id)).stacks.get("copper-ore")).toBe(4n);
  expect(await experienceOf(miner, "mining")).toBe(16n);
  expect(await participantsOpen(run.id)).toBe(0);
  expect((await pool.query("select deleted_at is not null as deleted from game.characters where id = $1", [miner])).rows).toEqual([{ deleted: true }]);
  expect((await api().inject({ method: "GET", url: `/characters/${miner}`, headers: owner.headers })).statusCode).toBe(404);
  expect(await reconcile(owner, run.id)).toEqual(closed);
  expect((await started(await gather(owner, other, "green-fields:copper-vein"))).id).not.toBe(run.id);
}, 15_000);

test("excluir depois do instante agendado, sem reconciliar antes, fecha a coleta no instante e exclui o personagem", async () => {
  const owner = await newAccount();
  const miner = await newCharacter(owner, 1);
  const run = await started(await gather(owner, miner, "green-fields:copper-vein"));
  now += 100_000;
  await stop(owner, run.id);
  now += 5 * hourMs;
  expect((await api().inject({ method: "DELETE", url: `/characters/${miner}`, headers: owner.headers })).statusCode).toBe(204);
  expect(await reconcile(owner, run.id)).toMatchObject({
    processedMs: 120_000, stopMs: 120_000, endReason: "stopped", result: { loot: [{ itemId: "copper-ore", quantity: "4" }], profession: { cycles: 4 } },
  });
  expect(await stackOf(owner, "copper-ore")).toBe(4n);
  expect(await experienceOf(miner, "mining")).toBe(16n);

  // Também depois do prazo, sem parada pedida: o prazo fecha a coleta e a exclusão segue.
  const other = await newCharacter(owner, 2);
  const open = await started(await gather(owner, other, "green-fields:copper-vein"));
  expect((await api().inject({ method: "DELETE", url: `/characters/${other}`, headers: owner.headers })).statusCode).toBe(409);
  now += activityDurationMs + 1_000;
  expect((await api().inject({ method: "DELETE", url: `/characters/${other}`, headers: owner.headers })).statusCode).toBe(204);
  expect(await reconcile(owner, open.id)).toMatchObject({ endReason: "time-limit", processedMs: activityDurationMs, result: { profession: { cycles: 1_440 } } });
}, 20_000);

test("atributos, habilidades e builds não encerram a fabricação em andamento", async () => {
  const owner = await newAccount();
  const crafter = await newCharacter(owner, 2);
  await pool.query("update game.characters set level = 3 where id = $1", [crafter]);
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 20n }] });
  const run = await started(await craft(owner, crafter, [ring(4)]));
  now += 100_000;
  const open = async () => {
    const current = await reconcile(owner, run.id);
    expect(current).toMatchObject({ finishedAt: null, stopMs: null, endReason: null, profession: { completedUnits: 2 } });
    expect((await pool.query("select count(*)::int as n from game.activity_participants where activity_id = $1 and released_at is null", [run.id])).rows)
      .toEqual([{ n: 1 }]);
    expect(await reservationsOf(run.id)).toEqual({ stacks: [["copper-ingot", 4n]], gold: { reserved: "40", remaining: "20" } });
  };
  await open();

  const base = `/characters/${crafter}`;
  const send = (method: "PUT", suffix: string, payload: object) => api().inject({ method, url: `${base}${suffix}`, headers: owner.headers, payload });
  const attributes = await send("PUT", "/attributes", { strength: 4, intelligence: 0, vitality: 0, agility: 0, spirit: 0 });
  expect(attributes.statusCode).toBe(200);
  expect((await send("PUT", "/skills/fireball", { rank: 1 })).statusCode).toBe(200);
  const build = await send("PUT", "/builds/pve", { revision: 0, actions: [{ skillId: "fireball", condition: { kind: "always" } }], passives: [] });
  expect(build.statusCode).toBe(200);
  expect(build.json()).toMatchObject({ mode: "pve", revision: 1, actions: [{ skillId: "fireball" }] });
  await open();

  // A fila segue até o fim com o mesmo cursor, sem parada: só a exclusão encerra a atividade (`any`).
  now += 100_000;
  expect(await reconcile(owner, run.id)).toMatchObject({
    endReason: "completed", processedMs: 180_000, profession: { completedUnits: 4 }, result: { returned: [], profession: { units: 4, goldReturned: "0" } },
  });
  expect(await stackOf(owner, "copper-ingot")).toBe(12n);
  expect((await inventoryOf(owner)).gold).toBe("60");
  expect(obtained((await inventoryOf(owner)).equipment)).toHaveLength(4);
});

test("a repetição do início continua valendo depois que o executor da atividade deixou de estar registrado", async () => {
  const owner = await newAccount();
  const [crafter, gatherer] = [await newCharacter(owner, 1), await newCharacter(owner, 2)];
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 20n }] });

  // Uma versão anterior do conteúdo inicia as atividades em outra instância da API; a atual não a conhece.
  const previousContent = { ...professionsContent, version: "professions-0.0.0-test" };
  const previous = createProfessionRunners(previousContent);
  const previousApp = await createApp(url, { runners: [greenFieldsRunner, previous.gathering, previous.crafting], now: () => now });
  await previousApp.init();
  const startOn = async (instance: typeof previousApp, path: string, payload: object, key: string) => instance.inject({
    method: "POST", url: path, headers: { ...owner.headers, "idempotency-key": key }, payload,
  });
  const queue = [ring(2)];
  const [craftKey, gatherKey] = [randomUUID(), randomUUID()];
  let craftRun: Awaited<ReturnType<typeof started>>;
  let gatherRun: Awaited<ReturnType<typeof started>>;
  try {
    craftRun = await started(await startOn(previousApp, "/professions/crafting", { characterId: crafter, queue }, craftKey));
    gatherRun = await started(await startOn(previousApp, "/professions/gathering", { characterId: gatherer, nodeId: "green-fields:copper-vein" }, gatherKey));
  } finally {
    await previousApp.close();
  }
  expect([craftRun.runnerId, gatherRun.runnerId]).toEqual([previous.crafting.id, previous.gathering.id]);
  expect(craftRun.runnerId).not.toBe(craftingRunner.id);
  expect(previous.crafting.id).toContain(previousContent.version);
  expect(previous.crafting.id).toContain(previous.crafting.versions.engineVersion);

  // O mesmo pedido repetido na API atual devolve as atividades já criadas, sem nova reserva nem 409.
  const again = await started(await craft(owner, crafter, queue, craftKey));
  expect(again).toMatchObject({ id: craftRun.id, runnerId: previous.crafting.id });
  expect(await started(await gather(owner, gatherer, "green-fields:copper-vein", gatherKey))).toMatchObject({ id: gatherRun.id });
  expect(await stackOf(owner, "copper-ingot")).toBe(16n);
  expect((await inventoryOf(owner)).gold).toBe("80");
  // Outro corpo com a mesma chave continua recusado.
  expect((await craft(owner, crafter, [ring(1)], craftKey)).statusCode).toBe(409);
  expect((await gather(owner, gatherer, "green-fields:pine-grove", gatherKey)).statusCode).toBe(409);
  expect((await pool.query("select count(*)::int as n from game.activities where account_id = $1", [owner.id])).rows).toEqual([{ n: 2 }]);
});

test("uma reserva divergente do motor recusa o lote sem efeitos e mantém a atividade intacta", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 10n }] });
  const run = await started(await craft(owner, character, [ring(2)]));
  await pool.query("update game.activities set runner_id = $2 where id = $1", [run.id, faultyCraftingRunner.id]);
  now += 60_000;
  const failure = await api().inject({ method: "GET", url: `/activities/${run.id}`, headers: owner.headers });
  expect(failure.statusCode).toBe(503);
  expect((await pool.query("select processed_ms::int, revision, finished_at from game.activities where id = $1", [run.id])).rows)
    .toEqual([{ processed_ms: 0, revision: 0, finished_at: null }]);
  expect(await reservationsOf(run.id)).toEqual({ stacks: [["copper-ingot", 4n]], gold: { reserved: "20", remaining: "20" } });
  expect(await experienceOf(character, "jewelcrafting")).toBe(0n);
  expect(obtained((await inventoryOf(owner)).equipment)).toHaveLength(0);
  expect((await pool.query("select count(*)::int as n from game.activity_settlements where activity_id = $1", [run.id])).rows).toEqual([{ n: 0 }]);
});

test("as restrições do banco recusam XP negativa, reserva de ouro fora da faixa e receita de origem desconhecida", async () => {
  const owner = await newAccount();
  const character = await newCharacter(owner);
  await expect(pool.query("insert into game.character_professions (character_id, profession_id, experience) values ($1, 'mining', -1)", [character]))
    .rejects.toMatchObject({ code: "23514", constraint: "character_professions_experience" });
  await expect(pool.query("insert into game.character_professions (character_id, profession_id, experience) values ($1, 'fishing', 1)", [character]))
    .rejects.toMatchObject({ code: "22P02" });
  await grant(owner.id, { gold: 100n, stacks: [{ itemId: "copper-ingot", quantity: 2n }] });
  const run = await started(await craft(owner, character, [ring(1)]));
  await expect(pool.query("update game.activity_gold_reservations set remaining = 11 where activity_id = $1", [run.id]))
    .rejects.toMatchObject({ code: "23514", constraint: "activity_gold_reservations_range" });
  await expect(pool.query("update game.activity_gold_reservations set remaining = -1 where activity_id = $1", [run.id]))
    .rejects.toMatchObject({ code: "23514", constraint: "activity_gold_reservations_range" });
  await expect(pool.query(`insert into game.account_recipes (account_id, recipe_id, source, content_version, learned_at)
    values ($1, 'saw-oak-plank', 'gift', 'x', now())`, [owner.id])).rejects.toMatchObject({ code: "23514", constraint: "account_recipes_source" });
});
