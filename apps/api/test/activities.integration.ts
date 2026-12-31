import { randomBytes, randomUUID } from "node:crypto";
import { activity as activityDto } from "@medieval-rpg/contracts";
import { starterPotions } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import { lockEconomyAccount } from "../src/economy/economy-operation.js";
import { ActivitiesService } from "../src/activities/activities.service.js";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth.service.js";
import { PresenceService } from "../src/auth/presence.service.js";
import { DatabaseService } from "../src/db/database.service.js";
import { activitySettlements, activityDurationMs } from "../src/db/schema.js";
import { applyAssetChanges } from "../src/economy/asset-changes.js";
import { fixtureItem, fixtureRunner } from "./activity-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 10, 28);
const idSchema = z.object({ id: z.uuidv7() });
let now = epoch;
let failFromMs: number | undefined;
let app: Awaited<ReturnType<typeof createApp>> | undefined;

const failingRunner: typeof fixtureRunner = {
  ...fixtureRunner, id: "activity-failure-fixture-v1",
  advance(input) {
    if (input.fromMs === failFromMs) throw new Error("Falha controlada no executor.");
    return fixtureRunner.advance(input);
  },
};

// Encerra a atividade por regra de jogo exatamente no corte de 12 horas.
const endingAtCutoffRunner: typeof fixtureRunner = {
  ...fixtureRunner, id: "activity-ending-at-cutoff-fixture-v1",
  advance(input) {
    const batch = fixtureRunner.advance(input);
    return input.toMs === activityDurationMs ? { ...batch, endedAtMs: input.toMs } : batch;
  },
};
const expeditionRunner = { ...fixtureRunner, id: "expedition-fixture-v1", continuous: true };

function api() {
  if (app === undefined) throw new Error("API de teste indisponível.");
  return app;
}

function service() {
  return api().get(ActivitiesService);
}

const starterStack = { itemId: starterPotions.itemId, quantity: starterPotions.quantity.toString() };

async function newAccount(remoteAddress = "127.0.0.1") {
  const payload = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
  const register = await api().inject({ method: "POST", url: "/auth/register", payload, remoteAddress });
  expect(register.statusCode).toBe(201);
  const login = await api().inject({ method: "POST", url: "/auth/login", payload: loginCredentials(payload), remoteAddress });
  expect(login.statusCode).toBe(200);
  const { accessToken } = z.object({ accessToken: z.string() }).parse(login.json());
  return { id: idSchema.parse(register.json()).id, accessToken, credentials: payload, headers: { authorization: `Bearer ${accessToken}` } };
}

async function newCharacter(owner: Awaited<ReturnType<typeof newAccount>>, classId = "mage", slot = 1) {
  const result = await api().inject({ method: "POST", url: "/characters", headers: owner.headers,
    payload: { classId, slot } });
  expect(result.statusCode).toBe(201);
  return idSchema.parse(result.json()).id;
}

async function changeAssets(accountId: string, input: Omit<Parameters<typeof applyAssetChanges>[2], "operationKey" | "reason">) {
  const key = (await pool.query("select uuidv7() as id")).rows[0];
  return api().get(DatabaseService).db.transaction((tx) => applyAssetChanges(tx, accountId, {
    ...input, operationKey: idSchema.parse(key).id, reason: "test-activity-fixture",
  }));
}

async function savedCheckpoint(id: string) {
  const record = await pool.query("select seed, checkpoint from game.activities where id = $1", [id]);
  return z.object({ seed: z.string(), checkpoint: z.json() }).parse(record.rows[0]);
}

function settlements(id: string) {
  return pool.query<{ from_ms: number; to_ms: number; closing: boolean }>(
    "select from_ms::int, to_ms::int, closing from game.activity_settlements where activity_id = $1 order by from_ms", [id],
  );
}

async function inventoryOf(owner: Awaited<ReturnType<typeof newAccount>>) {
  const result = await api().inject({ method: "GET", url: "/inventory", headers: owner.headers });
  expect(result.statusCode).toBe(200);
  return z.object({ gold: z.string(), stacks: z.array(z.object({ itemId: z.string(), quantity: z.string() })),
    equipment: z.array(idSchema.extend({ equipped: z.unknown() })) }).parse(result.json());
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [fixtureRunner, failingRunner, endingAtCutoffRunner, expeditionRunner], now: () => now });
  await app.init();
}, 10_000);

beforeEach(() => {
  now = epoch;
  failFromMs = undefined;
});

afterAll(async () => {
  try { await app?.close(); } finally { await pool.end(); }
});

test("liquida 12 horas uma vez sob concorrência e reproduz a execução contínua", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const reserved = [{ itemId: fixtureItem, quantity: 3n }] as const;
  await changeAssets(owner.id, { stacks: [...reserved] });
  const request = { characterId, runnerId: fixtureRunner.id, operationKey: randomUUID(), reserved: [...reserved] };
  const [started, repeated] = await Promise.all([service().start(owner.id, request), service().start(owner.id, request)]);
  expect(repeated).toEqual(started);
  expect(started.expiresAt).toEqual(new Date(started.startedAt.getTime() + activityDurationMs));
  const initial = await savedCheckpoint(started.id);
  // Sobram só as poções iniciais do recrutamento (D-348).
  expect((await inventoryOf(owner)).stacks).toEqual([starterStack]);
  const expected = fixtureRunner.advance({ ...initial, fromMs: 0, toMs: activityDurationMs, closing: true, reserved });
  expect(expected.experience).toBeGreaterThan(0n);

  now += 31;
  expect((await service().reconcile(owner.id, started.id)).processedMs).toBe(31);
  expect((await savedCheckpoint(started.id)).checkpoint).toMatchObject({ encounter: { timeline: { nowMs: 31 } } });
  now += 89_000;
  expect((await service().reconcile(owner.id, started.id)).processedMs).toBe(89_031);
  now = epoch + activityDurationMs + 8_000;
  await expect(service().start(owner.id, { ...request, operationKey: randomUUID() })).rejects.toMatchObject({ status: 409 });
  const outcomes = await Promise.all([service().reconcile(owner.id, started.id), service().reconcile(owner.id, started.id)]);
  expect(outcomes[0]).toEqual(outcomes[1]);
  expect(outcomes[0]).toMatchObject({ processedMs: activityDurationMs, expiresAt: started.expiresAt, finishedAt: new Date(now) });

  const periods = (await settlements(started.id)).rows;
  expect(periods.map(({ from_ms }) => from_ms)).toEqual([0, ...periods.slice(0, -1).map(({ to_ms }) => to_ms)]);
  expect(periods.filter(({ closing }) => closing)).toEqual([periods.at(-1)]);
  expect((await savedCheckpoint(started.id)).checkpoint).toEqual(expected.checkpoint);
  expect((await pool.query("select experience from game.characters where id = $1", [characterId])).rows)
    .toEqual([{ experience: expected.experience.toString() }]);
  const expectedStock = (expected.loot[0]?.quantity ?? 0n) + reserved[0].quantity - (expected.consumed[0]?.quantity ?? 0n);
  expect(await inventoryOf(owner)).toMatchObject({ gold: expected.gold.toString(),
    stacks: [starterStack, { itemId: fixtureItem, quantity: expectedStock.toString() }] });
  // Além do loot, a conta guarda a arma inicial concedida na criação do personagem.
  expect((await inventoryOf(owner)).equipment).toHaveLength(expected.equipmentGrants.length + 1);
  expect(await service().reconcile(owner.id, started.id)).toEqual(outcomes[0]);
  expect((await settlements(started.id)).rows).toEqual(periods);

  const renewed = await service().start(owner.id, { ...request, reserved: [], operationKey: randomUUID() });
  expect(renewed.id).not.toBe(started.id);
  expect(renewed.startedAt).toEqual(new Date(now));
  expect(renewed.expiresAt).toEqual(new Date(now + activityDurationMs));
  expect((await service().start(owner.id, request)).id).toBe(started.id);
}, 20_000);

test("presença em outra aba mantém a expedição após 12 horas e o retorno antecipado preserva a mesma expedição", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const auth = api().get(AuthService);
  const presence = api().get(PresenceService);
  const session = await auth.findSession(owner.accessToken);
  if (!session) throw new Error("Sessão de teste ausente.");
  const otherTab = await presence.open(session);
  const thisTab = await presence.open(session);
  if (!thisTab || !otherTab) throw new Error("Conexão de teste ausente.");
  const activity = await service().start(owner.id, { characterId, runnerId: expeditionRunner.id, operationKey: randomUUID() });
  expect(activity.expiresAt).toBeNull();
  now += 60_000;
  await presence.close(owner.id, thisTab);
  for (; now <= epoch + activityDurationMs + 60_000; now += 80_000) {
    expect(await presence.renew(session, otherTab)).toBe(true);
  }
  const online = await service().reconcile(owner.id, activity.id);
  expect(online).toMatchObject({ processedMs: now - epoch, finishedAt: null, expiresAt: null });
  expect(online.processedMs).toBeGreaterThan(activityDurationMs);
  expect((await api().inject({ method: "POST", url: "/auth/logout", headers: owner.headers })).statusCode).toBe(204);
  expect(await presence.renew(session, otherTab)).toBe(false);

  now += activityDurationMs - 1;
  const login = await auth.login(owner.credentials);
  const returned = await auth.findSession(login.accessToken);
  if (!returned) throw new Error("Sessão de retorno ausente.");
  expect(await presence.open(returned)).not.toBeNull();
  expect(await service().reconcile(owner.id, activity.id))
    .toMatchObject({ id: activity.id, processedMs: now - epoch, finishedAt: null, expiresAt: null });
}, 20_000);

test.each([{ silent: false, lateBy: 0 }, { silent: true, lateBy: 60_000 }])(
  "fixa o limite offline com perda silenciosa $silent e retorno $lateBy ms depois do corte",
  async ({ silent, lateBy }) => {
    const owner = await newAccount();
    const characterId = await newCharacter(owner);
    const presence = api().get(PresenceService);
    const session = await api().get(AuthService).findSession(owner.accessToken);
    if (!session) throw new Error("Sessão de teste ausente.");
    const tab = await presence.open(session);
    if (!tab) throw new Error("Conexão de teste ausente.");
    const activity = await service().start(owner.id, { characterId, runnerId: expeditionRunner.id, operationKey: randomUUID() });
    const initial = await savedCheckpoint(activity.id);
    now += 30_000;
    expect(await presence.renew(session, tab)).toBe(true);
    if (!silent) await presence.close(owner.id, tab);
    const cutoff = now + (silent ? 90_000 : 0) + activityDurationMs;

    now = cutoff + lateBy;
    expect(await presence.renew(session, tab)).toBe(false);
    expect(await presence.open(session)).not.toBeNull();
    expect((await service().listLatest(owner.id))[0]?.expiresAt).toEqual(new Date(cutoff));

    const [first, second] = await Promise.all([service().reconcile(owner.id, activity.id), service().reconcile(owner.id, activity.id)]);
    expect(first).toEqual(second);
    expect(first).toMatchObject({ processedMs: cutoff - epoch, expiresAt: new Date(cutoff), endReason: "offline-limit", finishedAt: new Date(now) });
    const expected = expeditionRunner.advance({ ...initial, fromMs: 0, toMs: cutoff - epoch, closing: true, reserved: [] });
    expect((await savedCheckpoint(activity.id)).checkpoint).toEqual(expected.checkpoint);
    expect(first.result.gold).toBe(expected.gold.toString());
    expect((await inventoryOf(owner)).gold).toBe(expected.gold.toString());
    expect((await settlements(activity.id)).rows.filter(({ closing }) => closing)).toHaveLength(1);
    expect((await service().start(owner.id, { characterId, runnerId: expeditionRunner.id, operationKey: randomUUID() })).id)
      .not.toBe(activity.id);
  },
  15_000,
);

test("WebSocket autentica o retorno no corte exato após perda silenciosa", async () => {
  const owner = await newAccount("127.0.0.2");
  const characterId = await newCharacter(owner);
  await api().listen(0, "127.0.0.1");
  const url = new URL("/presence", await api().getUrl());
  url.protocol = "ws:";
  async function connect() {
    const socket = new WebSocket(url);
    const ready = new Promise<unknown>((resolve, reject) => {
      socket.addEventListener("open", () => socket.send(owner.accessToken), { once: true });
      socket.addEventListener("message", ({ data }) => resolve(data), { once: true });
      socket.addEventListener("close", () => reject(new Error("Conexão fechada antes da confirmação.")), { once: true });
    });
    expect(await ready).toBe("ready");
    return socket;
  }
  const first = await connect();
  try {
    const activity = await service().start(owner.id, { characterId, runnerId: expeditionRunner.id, operationKey: randomUUID() });
    const initial = await savedCheckpoint(activity.id);

    // O relógio de teste avança sem confirmação ou fechamento da primeira conexão.
    now = epoch + 90_000 + activityDurationMs;
    const returned = await connect();
    try {
      const response = await api().inject({ method: "GET", url: `/activities/${activity.id}`, headers: owner.headers });
      expect(response.statusCode).toBe(200);
      const ended = activityDto.parse(response.json());
      expect(ended).toMatchObject({
        endReason: "offline-limit", expiresAt: new Date(now).toISOString(), processedMs: now - epoch,
      });
      const expected = expeditionRunner.advance({ ...initial, fromMs: 0, toMs: now - epoch, closing: true, reserved: [] });
      expect((await inventoryOf(owner)).gold).toBe(expected.gold.toString());
      expect(ended.result.gold).toBe(expected.gold.toString());
    } finally {
      returned.close();
    }
  } finally {
    first.close();
  }
}, 15_000);

test("troca de equipamento encerra o encontro parcial, conserva HP, MP e consumo e permite reinício explícito", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const reserved = [{ itemId: fixtureItem, quantity: 3n }];
  await changeAssets(owner.id, { stacks: reserved, equipmentGrants: ["apprentice-staff"] });
  const equipmentId = idSchema.parse((await inventoryOf(owner)).equipment.find(({ equipped }) => equipped === null)).id;
  const request = { characterId, runnerId: fixtureRunner.id, operationKey: randomUUID(), reserved };
  const started = await service().start(owner.id, request);
  const baseline = await savedCheckpoint(started.id);
  const cutoff = 3_000;
  now += cutoff;
  const expected = fixtureRunner.advance({ ...baseline, fromMs: 0, toMs: cutoff, closing: true, reserved });
  expect(expected.experience).toBe(0n);
  expect(expected.resources).not.toEqual({ hp: 100_000, mp: 90 });
  const key = randomUUID();
  const equip = (slot: string) => api().inject({ method: "PUT", url: `/characters/${characterId}/equipment/${slot}`,
    headers: { ...owner.headers, "idempotency-key": key }, payload: { equipmentId } });
  expect((await equip("head")).statusCode).toBe(400);
  expect((await settlements(started.id)).rows).toEqual([]);
  expect((await equip("main-hand")).statusCode).toBe(204);
  expect(await service().reconcile(owner.id, started.id)).toMatchObject({ processedMs: cutoff, stopMs: cutoff, finishedAt: new Date(now) });
  expect((await savedCheckpoint(started.id)).checkpoint).toMatchObject({ resources: expected.resources, encounter: null });
  expect((await settlements(started.id)).rows).toEqual([{ from_ms: 0, to_ms: cutoff, closing: true }]);
  expect(await inventoryOf(owner)).toMatchObject({ gold: "0", stacks: [starterStack, { itemId: fixtureItem, quantity: "2" }] });

  now += 9_000;
  const restarted = await service().start(owner.id, { ...request, reserved: [], operationKey: randomUUID() });
  expect((await savedCheckpoint(restarted.id)).checkpoint).toMatchObject({ resources: expected.resources });
  expect((await equip("main-hand")).statusCode).toBe(204);
  expect((await settlements(restarted.id)).rows).toEqual([]);
  const deleted = await api().inject({ method: "DELETE", url: `/characters/${characterId}`, headers: owner.headers });
  expect(deleted.statusCode).toBe(204);
  expect((await settlements(restarted.id)).rows).toEqual([{ from_ms: 0, to_ms: 0, closing: true }]);
}, 15_000);

test("recupera do último checkpoint quando o executor falha ou a versão fica indisponível", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const started = await service().start(owner.id, { characterId, runnerId: failingRunner.id, operationKey: randomUUID() });
  failFromMs = 900_000;
  now += 1_950_000;
  await expect(service().reconcile(owner.id, started.id)).rejects.toMatchObject({ status: 503 });
  const committed = [{ from_ms: 0, to_ms: 900_000, closing: false }];
  expect((await settlements(started.id)).rows).toEqual(committed);
  const saved = await savedCheckpoint(started.id);
  const restarted = new ActivitiesService(api().get(DatabaseService), { runners: [fixtureRunner], now: () => now });
  await expect(restarted.reconcile(owner.id, started.id)).rejects.toMatchObject({ status: 503 });
  expect(await savedCheckpoint(started.id)).toEqual(saved);
  expect((await settlements(started.id)).rows).toEqual(committed);

  failFromMs = undefined;
  const recovered = new ActivitiesService(api().get(DatabaseService), { runners: [failingRunner], now: () => now });
  expect(await recovered.reconcile(owner.id, started.id)).toMatchObject({ processedMs: 1_950_000, finishedAt: null });
  expect((await settlements(started.id)).rows).toEqual([...committed,
    { from_ms: 900_000, to_ms: 1_800_000, closing: false }, { from_ms: 1_800_000, to_ms: 1_950_000, closing: false }]);
}, 15_000);

test("impede reserva concorrente e reverte a liquidação inteira quando a carteira não comporta a recompensa", async () => {
  const owner = await newAccount();
  const other = await newAccount();
  const characters = [await newCharacter(owner), await newCharacter(owner, "warrior", 2)];
  const reserved = [{ itemId: fixtureItem, quantity: 2n }];
  const gold = 9_223_372_036_854_775_807n;
  await changeAssets(owner.id, { gold, stacks: reserved });
  const requests = characters.map((characterId) => ({ characterId, runnerId: fixtureRunner.id, operationKey: randomUUID(), reserved }));
  const outcomes = await Promise.allSettled(requests.map((request) => service().start(owner.id, request)));
  const started = outcomes.find((outcome) => outcome.status === "fulfilled")?.value;
  expect(outcomes.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
  const rejected = outcomes.find((outcome) => outcome.status === "rejected");
  expect(rejected?.reason).toMatchObject({ status: 409 });
  if (started === undefined) throw new Error("Atividade de teste indisponível.");
  await expect(service().stop(other.id, started.id)).rejects.toMatchObject({ status: 404 });
  const saved = await savedCheckpoint(started.id);
  now += 89_000;
  await expect(service().stop(owner.id, started.id)).rejects.toMatchObject({ status: 503 });
  expect(await savedCheckpoint(started.id)).toEqual(saved);
  expect((await settlements(started.id)).rows).toEqual([]);
  expect((await pool.query("select experience from game.characters where id = $1", [started.characterId])).rows)
    .toEqual([{ experience: "0" }]);
  expect((await pool.query("select remaining from game.inventory_reservations where activity_id = $1", [started.id])).rows)
    .toEqual([{ remaining: "2" }]);
  expect((await inventoryOf(owner)).gold).toBe(gold.toString());

  await changeAssets(owner.id, { gold: -100n });
  now += 8_000;
  expect(await service().stop(owner.id, started.id)).toMatchObject({ processedMs: 89_000, stopMs: 89_000 });
  expect((await settlements(started.id)).rows).toEqual([{ from_ms: 0, to_ms: 89_000, closing: true }]);
}, 15_000);

test("a projeção devolvida reflete o stopMs gravado quando a regra encerra exatamente no corte", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const started = await service().start(owner.id, { characterId, runnerId: endingAtCutoffRunner.id, operationKey: randomUUID() });
  now = epoch + activityDurationMs + 1_000;
  const settled = await service().reconcile(owner.id, started.id);
  const stored = await pool.query("select processed_ms::int, stop_ms::int, finished_at from game.activities where id = $1", [started.id]);
  expect(stored.rows).toEqual([{ processed_ms: activityDurationMs, stop_ms: null, finished_at: new Date(now) }]);
  expect(settled).toMatchObject({ processedMs: activityDurationMs, stopMs: null, finishedAt: new Date(now) });
  const [latest] = await service().listLatest(owner.id);
  expect(latest).toMatchObject({ id: started.id, processedMs: activityDurationMs, stopMs: null });

  // Encerramento antes do corte previsto continua fixando o instante liquidado.
  const early = await service().start(owner.id, { characterId, runnerId: fixtureRunner.id, operationKey: randomUUID() });
  now += 3_000;
  const stopped = await service().stop(owner.id, early.id);
  expect(stopped).toMatchObject({ processedMs: 3_000, stopMs: 3_000 });
  expect((await pool.query("select stop_ms::int from game.activities where id = $1", [early.id])).rows).toEqual([{ stop_ms: 3_000 }]);
}, 30_000);

test("a parada gravada por um relógio adiantado fecha o combate no instante gravado, sem esperar o relógio local", async () => {
  const owner = await newAccount("127.0.0.3");
  const characterId = await newCharacter(owner);
  const started = await service().start(owner.id, { characterId, runnerId: fixtureRunner.id, operationKey: randomUUID() });
  now += 3_000;
  // Outra instância (ou um POST /stop concorrente) gravou a parada 5 s à frente deste relógio.
  await pool.query("update game.activities set stop_ms = 8000, revision = revision + 1 where id = $1", [started.id]);
  const stopped = await service().stop(owner.id, started.id);
  expect(stopped).toMatchObject({ processedMs: 8_000, stopMs: 8_000, endReason: "stopped" });
  expect(stopped.finishedAt).not.toBeNull();
  expect((await pool.query("select count(*)::int as n from game.activity_participants where activity_id = $1 and released_at is null",
    [started.id])).rows).toEqual([{ n: 0 }]);
}, 30_000);

test("o relatório espera a liquidação em andamento e não pula o resultado dela", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const started = await service().start(owner.id, { characterId, runnerId: fixtureRunner.id, operationKey: randomUUID() });
  const since = new Date(now - 1_000);
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  let locked: () => void = () => undefined;
  const lockTaken = new Promise<void>((resolve) => { locked = resolve; });

  // Liquidação em andamento: lê o relógio (T) sob o lock da conta, insere a linha e só depois faz commit.
  now += 1_000;
  const settling = api().get(DatabaseService).db.transaction(async (tx) => {
    await lockEconomyAccount(tx, owner.id);
    await tx.insert(activitySettlements).values({
      activityId: started.id, fromMs: 0, toMs: 1_000, closing: false, createdAt: new Date(now),
      summary: { experience: "0", gold: "7", loot: [], equipmentGrants: [], consumed: [], returned: [] },
    });
    locked();
    await gate;
  });
  await lockTaken;

  // O relatório chega 5 ms depois, com a linha ainda invisível, e não pode devolver um cursor que a pule.
  now += 5;
  let reported = false;
  const report = service().report(owner.id, since).then((result) => { reported = true; return result; });
  await new Promise((resolve) => setTimeout(resolve, 250));
  expect(reported).toBe(false);
  release();
  await settling;
  const result = await report;
  expect(result.characters).toEqual([expect.objectContaining({ characterId, gold: "7" })]);
  const next = await service().report(owner.id, new Date(result.generatedAt));
  expect(next.characters).toEqual([]);

  // Liquidação posterior no mesmo milissegundo do cursor entra no relatório seguinte.
  await api().get(DatabaseService).db.transaction(async (tx) => {
    await lockEconomyAccount(tx, owner.id);
    await tx.insert(activitySettlements).values({
      activityId: started.id, fromMs: 1_000, toMs: 2_000, closing: false, createdAt: new Date(result.generatedAt),
      summary: { experience: "0", gold: "3", loot: [], equipmentGrants: [], consumed: [], returned: [] },
    });
  });
  now += 1;
  expect((await service().report(owner.id, new Date(result.generatedAt))).characters)
    .toEqual([expect.objectContaining({ gold: "3" })]);
}, 15_000);
