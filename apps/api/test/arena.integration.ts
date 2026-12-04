import { randomBytes, randomUUID } from "node:crypto";
import { arenaConfiguration, arenaOverview, characterDetail, trainingMatch, trainingMatchList, trainingReplay } from "@medieval-rpg/contracts";
import { soloReferenceActivityRules } from "@medieval-rpg/game-content";
import { experienceForLevel } from "@medieval-rpg/game-engine";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import { greenFieldsRunner } from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { trainingHistoryLimit, trainingIntervalMs } from "../src/arena/arena.service.js";
import { DatabaseService } from "../src/db/database.service.js";
import { applyAssetChanges } from "../src/economy/asset-changes.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 10, 30);
const idSchema = z.object({ id: z.uuidv7() });
const opponent = { kind: "reference", composition: { front: "paladin", middle: "rogue", rear: "archer" }, level: 6 } as const;
let now = epoch;
let authAddress = 1;
let app: Awaited<ReturnType<typeof createApp>> | undefined;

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

async function newCharacter(owner: Owner, classId: string, slot: number, level = 1) {
  const result = await api().inject({ method: "POST", url: "/characters", headers: owner.headers,
    payload: { classId, slot, name: `Arena ${slot}` } });
  expect(result.statusCode).toBe(201);
  const { id } = idSchema.parse(result.json());
  if (level > 1) {
    await pool.query("update game.characters set level = $2, experience = $3 where id = $1",
      [id, level, experienceForLevel(level, soloReferenceActivityRules.experienceCurve)]);
  }
  return id;
}

async function newTeam(level = 6) {
  const owner = await newAccount();
  const [front, middle, rear] = [
    await newCharacter(owner, "warrior", 1, level), await newCharacter(owner, "mage", 2, level),
    await newCharacter(owner, "cleric", 3, level),
  ];
  return { owner, formation: { front, middle, rear } };
}

function get(owner: Owner, path: string) {
  return api().inject({ method: "GET", url: path, headers: owner.headers });
}

function configure(owner: Owner, formation: object, revision: number) {
  return api().inject({ method: "PUT", url: "/arena/configuration", headers: owner.headers, payload: { formation, revision } });
}

function train(owner: Owner, key: string = randomUUID(), payload: object = { opponent }) {
  return api().inject({ method: "POST", url: "/arena/training", headers: { ...owner.headers, "idempotency-key": key }, payload });
}

async function overview(owner: Owner) {
  const result = await get(owner, "/arena");
  expect(result.statusCode).toBe(200);
  return arenaOverview.parse(result.json());
}

async function storedInput(id: string) {
  const { rows } = await pool.query("select input from game.arena_training_matches where id = $1", [id]);
  return z.object({
    seed: z.string(),
    attackers: z.array(z.object({
      id: z.string(), position: z.string(), level: z.int(), resources: z.object({ hp: z.int(), mp: z.int() }),
      secondaryStats: z.object({ maxHp: z.int(), maxMp: z.int() }),
      build: z.object({ actions: z.array(z.object({ skillId: z.string(), rank: z.int() })) }),
    })),
    defenders: z.array(z.object({ id: z.string(), classId: z.string(), level: z.int() })),
  }).parse(rows[0]?.input);
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [greenFieldsRunner], now: () => now });
  await app.init();
}, 10_000);

beforeEach(() => {
  now = epoch;
});

afterAll(async () => {
  try { await app?.close(); } finally { await pool.end(); }
});

test("configura a formação única da conta com propriedade, posições distintas e revisão", async () => {
  const { owner, formation } = await newTeam(1);
  const other = await newTeam(1);
  expect((await api().inject({ method: "GET", url: "/arena" })).statusCode).toBe(401);
  const initial = await overview(owner);
  expect(initial.configuration).toBeNull();
  expect(initial.rules).toMatchObject({ maxDurationMs: 180_000, trainingIntervalMs, historyLimit: trainingHistoryLimit });
  expect(initial.trainingAvailableInMs).toBe(0);
  expect((await train(owner)).statusCode).toBe(409);

  expect((await configure(owner, { ...formation, rear: formation.front }, 0)).statusCode).toBe(400);
  expect((await configure(owner, { ...formation, rear: other.formation.rear }, 0)).statusCode).toBe(404);
  expect((await configure(owner, formation, 1)).statusCode).toBe(409);
  const created = await configure(owner, formation, 0);
  expect(created.statusCode).toBe(200);
  expect(arenaConfiguration.parse(created.json())).toEqual({ formation, revision: 1 });
  expect((await configure(owner, formation, 1)).json()).toEqual({ formation, revision: 1 });
  expect((await configure(owner, formation, 0)).statusCode).toBe(409);

  const swapped = { front: formation.rear, middle: formation.middle, rear: formation.front };
  const attempts = await Promise.all([configure(owner, swapped, 1), configure(owner, formation, 1)]);
  // Repetir a formação salva é idempotente: se rodar antes da troca, as duas respostas são 200.
  expect([[200, 200], [200, 409]]).toContainEqual(attempts.map(({ statusCode }) => statusCode).sort());
  expect((await overview(owner)).configuration?.revision).toBe(2);
  expect((await overview(other.owner)).configuration).toBeNull();
}, 15_000);

test("treino usa snapshots reais com HP e MP cheios, sem alterar PvE, recursos, ouro ou itens", async () => {
  const { owner, formation } = await newTeam();
  expect((await configure(owner, formation, 0)).statusCode).toBe(200);
  const mage = `/characters/${formation.middle}`;
  expect((await api().inject({ method: "PUT", url: `${mage}/skills/fireball`, headers: owner.headers, payload: { rank: 2 } }))
    .statusCode).toBe(200);
  expect((await api().inject({ method: "PUT", url: `${mage}/builds/pvp`, headers: owner.headers,
    payload: { revision: 0, actions: [{ skillId: "fireball", condition: { kind: "always" } }], passives: [] } })).statusCode).toBe(200);

  const key = idSchema.parse((await pool.query("select uuidv7() as id")).rows[0]).id;
  await api().get(DatabaseService).db.transaction((tx) => applyAssetChanges(tx, owner.id, {
    operationKey: key, reason: "test-arena", gold: 50n, stacks: [], equipmentGrants: ["training-boots"],
  }));
  const stock = z.object({ equipment: z.array(z.object({ id: z.uuidv7(), definitionId: z.string() })) })
    .parse((await get(owner, "/inventory")).json());
  const bootsId = stock.equipment.find(({ definitionId }) => definitionId === "training-boots")?.id;
  expect((await api().inject({ method: "PUT", url: `/characters/${formation.front}/equipment/feet`,
    headers: { ...owner.headers, "idempotency-key": randomUUID() }, payload: { equipmentId: bootsId } })).statusCode).toBe(204);

  const started = await api().inject({ method: "POST", url: "/activities", headers: { ...owner.headers, "idempotency-key": randomUUID() },
    payload: { characterId: formation.front, locationId: greenFieldsRunner.locationId } });
  expect(started.statusCode).toBe(201);
  const activityId = idSchema.parse(started.json()).id;
  await pool.query("insert into game.character_resources (character_id, hp, mp) values ($1, 1, 0) on conflict (character_id) do update set hp = 1, mp = 0", [formation.middle]);
  const activityBefore = (await pool.query("select revision, processed_ms, checkpoint from game.activities where id = $1", [activityId])).rows;
  const before = await Promise.all([get(owner, "/inventory"), get(owner, "/characters")]).then((all) => all.map((entry) => entry.json()));
  // Restrito à formação: outros arquivos de teste gravam recursos em paralelo.
  const resourcesBefore = (await pool.query("select * from game.character_resources where character_id = any($1) order by character_id", [Object.values(formation)])).rows;

  const result = await train(owner);
  expect(result.statusCode).toBe(201);
  const match = trainingMatch.parse(result.json());
  expect(match).toMatchObject({ opponent, formation, rulesVersion: "pvp-training-0.1.0-experimental.3" });

  const input = await storedInput(match.id);
  expect(input.attackers.map(({ id, position }) => [position, id])).toEqual([
    ["front", formation.front], ["middle", formation.middle], ["rear", formation.rear],
  ]);
  for (const snapshot of input.attackers) {
    expect(snapshot.resources).toEqual({ hp: snapshot.secondaryStats.maxHp, mp: snapshot.secondaryStats.maxMp });
  }
  expect(input.attackers[1]?.build.actions).toEqual([expect.objectContaining({ skillId: "fireball", rank: 2 })]);
  const warrior = characterDetail.parse((await get(owner, `/characters/${formation.front}`)).json());
  expect(input.attackers[0]?.secondaryStats.maxHp).toBe(warrior.attributes.secondaryStats.maxHp);
  expect(input.defenders.map(({ classId, level }) => [classId, level])).toEqual([["paladin", 6], ["rogue", 6], ["archer", 6]]);

  const after = await Promise.all([get(owner, "/inventory"), get(owner, "/characters")]).then((all) => all.map((entry) => entry.json()));
  expect(after).toEqual(before);
  expect((await pool.query("select * from game.character_resources where character_id = any($1) order by character_id", [Object.values(formation)])).rows).toEqual(resourcesBefore);
  expect((await pool.query("select revision, processed_ms, checkpoint from game.activities where id = $1", [activityId])).rows)
    .toEqual(activityBefore);
  expect((await pool.query("select count(*)::int as count from game.economy_operations where account_id = $1 and reason not in ('test-arena', 'starter-weapon')",
    [owner.id])).rows).toEqual([{ count: 2 }]);

  const replayResult = await get(owner, `/arena/training/${match.id}/replay`);
  expect(replayResult.statusCode).toBe(200);
  const body = JSON.stringify(replayResult.json());
  expect(body).not.toContain(input.seed);
  expect(body).not.toContain("condition");
  const replay = trainingReplay.parse(replayResult.json());
  expect(replay).toMatchObject({ id: match.id, outcome: match.outcome, durationMs: match.durationMs });
  expect(replay.combatants.map(({ side, position }) => [side, position])).toEqual([
    ["player", "front"], ["player", "middle"], ["player", "rear"], ["enemy", "front"], ["enemy", "middle"], ["enemy", "rear"],
  ]);
  expect(replay.combatants.every(({ hp, maxHp }) => hp === maxHp)).toBe(true);
  expect(replay.combatants[0]?.equipmentAppearance).toEqual([
    expect.objectContaining({ slot: "main-hand", definitionId: "training-sword" }),
    expect.objectContaining({ slot: "feet", definitionId: "training-boots" }),
  ]);
  expect(replay.events.length).toBeGreaterThan(0);

  const outsider = await newAccount();
  expect((await get(outsider, `/arena/training/${match.id}/replay`)).statusCode).toBe(404);
  expect(trainingMatchList.parse((await get(outsider, "/arena/training")).json())).toEqual([]);
}, 20_000);

test("treino é idempotente, respeita o intervalo e guarda as últimas partidas", async () => {
  const { owner, formation } = await newTeam(4);
  expect((await configure(owner, formation, 0)).statusCode).toBe(200);
  expect((await train(owner, randomUUID(), { opponent: { ...opponent, level: 0 } })).statusCode).toBe(400);
  expect((await train(owner, randomUUID(), { opponent: { ...opponent, level: 101 } })).statusCode).toBe(400);
  expect((await train(owner, randomUUID(), {
    opponent: { ...opponent, composition: { front: "mage", middle: "mage", rear: "cleric" } },
  })).statusCode).toBe(400);

  const key = randomUUID();
  const repeated = await Promise.all([train(owner, key), train(owner, key)]);
  expect(repeated.map(({ statusCode }) => statusCode)).toEqual([201, 201]);
  const first = trainingMatch.parse(repeated[0]?.json());
  expect(trainingMatch.parse(repeated[1]?.json())).toEqual(first);
  expect((await train(owner, key, { opponent: { ...opponent, level: 7 } })).statusCode).toBe(409);
  expect((await overview(owner)).trainingAvailableInMs).toBe(trainingIntervalMs);

  now += trainingIntervalMs - 1;
  expect((await overview(owner)).trainingAvailableInMs).toBe(1);
  expect((await train(owner)).statusCode).toBe(429);
  now += 1;
  const racing = await Promise.all([train(owner), train(owner)]);
  expect(racing.map(({ statusCode }) => statusCode).sort()).toEqual([201, 429]);
  const winner = racing.find(({ statusCode }) => statusCode === 201);
  const ids = [first.id, trainingMatch.parse(winner?.json()).id];
  for (let index = 0; index < trainingHistoryLimit; index += 1) {
    now += trainingIntervalMs;
    const result = await train(owner);
    expect(result.statusCode).toBe(201);
    ids.push(trainingMatch.parse(result.json()).id);
  }
  const history = trainingMatchList.parse((await get(owner, "/arena/training")).json());
  expect(history.map(({ id }) => id)).toEqual(ids.slice(-trainingHistoryLimit).reverse());
  expect((await pool.query("select count(*)::int as count from game.arena_training_matches where account_id = $1", [owner.id])).rows)
    .toEqual([{ count: trainingHistoryLimit }]);
  expect((await get(owner, `/arena/training/${first.id}/replay`)).statusCode).toBe(404);
  // Repetir a chave de uma partida já descartada cria uma nova partida.
  now += trainingIntervalMs;
  expect((await train(owner, key)).statusCode).toBe(201);
}, 30_000);

test("formação com personagem excluído não inicia treino", async () => {
  const { owner, formation } = await newTeam(1);
  expect((await configure(owner, formation, 0)).statusCode).toBe(200);
  expect((await api().inject({ method: "DELETE", url: `/characters/${formation.rear}`, headers: owner.headers })).statusCode).toBe(204);
  const result = await train(owner);
  expect(result.statusCode).toBe(409);
  expect(result.json()).toMatchObject({ message: expect.stringContaining("formação") });
  expect((await overview(owner)).trainingAvailableInMs).toBe(0);
});
