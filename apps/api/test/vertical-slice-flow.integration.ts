import { randomBytes, randomUUID } from "node:crypto";
import {
  account, activity, activityList, characterDetail, characterList, encounterReplay, inventory, locationList, offlineReport, session,
} from "@medieval-rpg/contracts";
import { greenFields, verticalSliceActivityRules, verticalSliceContent, verticalSliceRules } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import { createPveRunner, greenFieldsRunner } from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { DatabaseService } from "../src/db/database.service.js";
import { applyAssetChanges } from "../src/economy/asset-changes.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const hourMs = 60 * 60_000;
let now = Date.UTC(2026, 11, 1, 9);
let app: Awaited<ReturnType<typeof createApp>> | undefined;

// Fixture de teste: Campos Verdes com botas garantidas no Javali, para o fluxo equipar uma recompensa real.
type Encounter = (typeof greenFields.encounters)[number];
const guaranteeEquipment = (encounter: Encounter): Encounter => ({
  ...encounter,
  drops: encounter.drops.map((drop) => (drop.kind === "equipment" ? { ...drop, chanceBps: 10_000 } : drop)),
});
const [firstEncounter, ...otherEncounters] = greenFields.encounters;
const bootsLocation = {
  ...greenFields,
  id: "test-boots-fields",
  encounters: [guaranteeEquipment(firstEncounter), ...otherEncounters.map(guaranteeEquipment)] as const,
};
const bootsRunner = createPveRunner({
  rules: verticalSliceActivityRules, location: bootsLocation, combatRules: verticalSliceRules, content: verticalSliceContent,
});

function api() {
  if (app === undefined) throw new Error("API de teste indisponível.");
  return app;
}

async function call<T>(schema: z.ZodType<T>, request: Parameters<ReturnType<typeof api>["inject"]>[0], status = 200) {
  const response = await api().inject(request);
  expect(response.statusCode, response.body).toBe(status);
  return schema.parse(response.json());
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [greenFieldsRunner, bootsRunner], now: () => now });
  await app.init();
}, 10_000);

afterAll(async () => {
  try {
    await app?.close();
  } finally {
    await pool.end();
  }
});

test("login, personagem, atividade, retorno, recompensa, equipar e reiniciar", async () => {
  const credentials = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
  const { id: accountId } = await call(account, { method: "POST", url: "/auth/register", payload: credentials }, 201);
  const { accessToken } = await call(session, { method: "POST", url: "/auth/login", payload: loginCredentials(credentials) });
  const headers = { authorization: `Bearer ${accessToken}` };

  const { id: characterId } = await call(characterDetail, {
    method: "POST", url: "/characters", headers, payload: { classId: "warrior", slot: 1 },
  }, 201);
  const locations = await call(locationList, { method: "GET", url: "/activities/locations", headers });
  expect(locations.map(({ encounters: _, ...rest }) => rest))
    .toContainEqual({ id: "green-fields", mode: "solo", minimumLevel: 1, reservableItems: ["minor-health-potion"] });

  const { rows: [operation] } = await pool.query("select uuidv7() as id");
  await api().get(DatabaseService).db.transaction((tx) => applyAssetChanges(tx, accountId, {
    operationKey: z.object({ id: z.uuidv7() }).parse(operation).id, reason: "test-flow",
    stacks: [{ itemId: "minor-health-potion", quantity: 3n }],
  }));

  const startedAt = new Date(now).toISOString();
  const startKey = randomUUID();
  const start = {
    method: "POST" as const, url: "/activities", headers: { ...headers, "idempotency-key": startKey },
    payload: { characterId, locationId: bootsLocation.id, reserved: [{ itemId: "minor-health-potion", quantity: "2" }] },
  };
  const started = await call(activity, start, 201);
  expect(await call(activity, start, 201)).toEqual(started);
  expect(started.result).toMatchObject({ experience: "0", victories: 0 });
  const reservedStock = await call(inventory, { method: "GET", url: "/inventory", headers });
  // 3 concedidas e 5 iniciais (D-348), menos 2 reservadas.
  expect(reservedStock.stacks).toEqual([{ itemId: "minor-health-potion", quantity: "6" }]);

  // Retorno após duas horas: a consulta reconcilia o período e devolve o resultado acumulado.
  now += 2 * hourMs;
  const [listed] = await call(activityList, { method: "GET", url: "/activities", headers });
  expect(listed?.id).toBe(started.id);
  const returned = await call(activity, { method: "GET", url: `/activities/${started.id}`, headers });
  expect(returned.processedMs).toBe(2 * hourMs);
  expect(returned.result.victories).toBeGreaterThan(0);
  expect(BigInt(returned.result.gold)).toBeGreaterThan(0n);
  expect(returned.result.equipmentGrants).toContain("training-boots");

  // O relatório cobre [since, generatedAt): uma liquidação no mesmo milissegundo do relógio fica para o próximo.
  now += 1;
  const report = await call(offlineReport, {
    method: "GET", url: `/activities/report?since=${encodeURIComponent(startedAt)}`, headers,
  });
  expect(report.characters).toEqual([{ ...returned.result, characterId, finishedActivities: 0 }]);
  const empty = await call(offlineReport, {
    method: "GET", url: `/activities/report?since=${encodeURIComponent(report.generatedAt)}`, headers,
  });
  expect(empty.characters).toEqual([]);

  const replay = await call(encounterReplay, { method: "GET", url: `/activities/${started.id}/replay`, headers });
  expect(replay.events.length).toBeGreaterThan(0);
  expect(replay.combatants.map(({ side }) => side)).toEqual(["player", "enemy"]);
  expect(replay.startedAtMs + replay.durationMs).toBeLessThanOrEqual(2 * hourMs);
  expect(JSON.stringify(replay)).not.toContain("seed");
  expect(await call(encounterReplay, { method: "GET", url: `/activities/${started.id}/replay`, headers })).toEqual(replay);

  const [warrior] = await call(characterList, { method: "GET", url: "/characters", headers });
  expect(warrior?.level).toBeGreaterThanOrEqual(2);
  expect(warrior?.experience).toBe(returned.result.experience);
  const stock = await call(inventory, { method: "GET", url: "/inventory", headers });
  expect(stock.gold).toBe(returned.result.gold);
  const boots = stock.equipment.find(({ definitionId }) => definitionId === "training-boots");
  expect(boots?.equipped).toBeNull();

  // Equipar encerra a atividade antes de alterar a build (D-286) e devolve as poções não usadas.
  now += 10 * 60_000;
  const equip = await api().inject({
    method: "PUT", url: `/characters/${characterId}/equipment/feet`,
    headers: { ...headers, "idempotency-key": randomUUID() }, payload: { equipmentId: boots?.id },
  });
  expect(equip.statusCode).toBe(204);
  expect(await call(activityList, { method: "GET", url: "/activities", headers })).toEqual([]);
  const [latest] = await call(activityList, { method: "GET", url: "/activities/latest", headers });
  expect(latest?.id).toBe(started.id);
  expect(latest?.finishedAt).not.toBeNull();
  const closed = await call(activity, { method: "GET", url: `/activities/${started.id}`, headers });
  expect(closed.finishedAt).not.toBeNull();
  const potions = (entries: { itemId: string; quantity: string }[]) =>
    BigInt(entries.find(({ itemId }) => itemId === "minor-health-potion")?.quantity ?? "0");
  const unused = 2n - potions(closed.result.consumed);
  expect(potions(closed.result.returned)).toBe(unused);
  const afterEquip = await call(inventory, { method: "GET", url: "/inventory", headers });
  expect(afterEquip.stacks.find(({ itemId }) => itemId === "minor-health-potion")?.quantity ?? "0")
    .toBe((6n + unused + potions(closed.result.loot)).toString());
  expect(afterEquip.equipment.find(({ id }) => id === boots?.id)?.equipped).toEqual({ characterId, slot: "feet" });

  // Reiniciar abre outro período de 12 horas a partir do horário do servidor.
  const restarted = await call(activity, {
    method: "POST", url: "/activities", headers: { ...headers, "idempotency-key": randomUUID() },
    payload: { characterId, locationId: "green-fields" },
  }, 201);
  expect(restarted.id).not.toBe(started.id);
  expect(restarted.startedAt).toBe(new Date(now).toISOString());
  expect((await call(activityList, { method: "GET", url: "/activities/latest", headers })).map(({ id }) => id)).toEqual([restarted.id]);
  now += 1;
  const final = await call(offlineReport, {
    method: "GET", url: `/activities/report?since=${encodeURIComponent(startedAt)}`, headers,
  });
  expect(final.characters[0]?.finishedActivities).toBe(1);
});

test("replay e relatório respeitam a conta e as entradas", async () => {
  const credentials = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
  await call(account, { method: "POST", url: "/auth/register", payload: credentials }, 201);
  const { accessToken } = await call(session, { method: "POST", url: "/auth/login", payload: loginCredentials(credentials) });
  const headers = { authorization: `Bearer ${accessToken}` };
  const missing = "019ad000-0000-7000-8000-000000000000";
  expect((await api().inject({ method: "GET", url: `/activities/${missing}/replay`, headers })).statusCode).toBe(404);
  expect((await api().inject({ method: "GET", url: "/activities/report", headers })).statusCode).toBe(400);
  expect((await api().inject({ method: "GET", url: "/activities/report?since=ontem", headers })).statusCode).toBe(400);
  expect((await api().inject({ method: "GET", url: "/activities/locations" })).statusCode).toBe(401);
});
