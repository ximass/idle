import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { rankedArenaOverview, rankedMatch, rankedMatchList, rankedReplay } from "@medieval-rpg/contracts";
import { rankedArenaPolicy as policy, soloReferenceActivityRules } from "@medieval-rpg/game-content";
import { experienceForLevel } from "@medieval-rpg/game-engine";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import { createApp } from "../src/app.js";
import { RankedArenaService } from "../src/arena/ranked-arena.service.js";
import { DatabaseService } from "../src/db/database.service.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 1);
const idSchema = z.object({ id: z.uuidv7() });
let now = epoch;
let rating: number;
let authAddress = 1;
let app: Awaited<ReturnType<typeof createApp>>;

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [], now: () => now }, { rankedArenaEnabled: true });
  await app.init();
});
beforeEach(() => {
  now = epoch;
  // Faixa isolada das contas de teste que persistem no PostgreSQL entre execuções.
  rating = randomInt(10_000, 1_000_000) * 1_000;
});
afterAll(async () => {
  await app?.close();
  await pool.end();
});

async function newAccount() {
  const remoteAddress = `127.0.2.${authAddress++}`;
  const payload = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
  const register = await app.inject({ method: "POST", url: "/auth/register", payload, remoteAddress });
  expect(register.statusCode).toBe(201);
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: loginCredentials(payload), remoteAddress });
  const { accessToken } = z.object({ accessToken: z.string() }).parse(login.json());
  return { id: idSchema.parse(register.json()).id, headers: { authorization: `Bearer ${accessToken}` } };
}

type Owner = Awaited<ReturnType<typeof newAccount>>;

async function setLevel(characterId: string, level: number) {
  await pool.query("update game.characters set level = $2, experience = $3 where id = $1",
    [characterId, level, experienceForLevel(level, soloReferenceActivityRules.experienceCurve)]);
}

async function newTeam(elo = rating, level = 1) {
  const owner = await newAccount();
  const classes = { front: "warrior", middle: "mage", rear: "cleric" } as const;
  const positions = ["front", "middle", "rear"] as const;
  const formation = { front: "", middle: "", rear: "" };
  for (const [index, position] of positions.entries()) {
    const result = await app.inject({ method: "POST", url: "/characters", headers: owner.headers,
      payload: { classId: classes[position], slot: index + 1, name: `Arena ${index + 1}` } });
    expect(result.statusCode).toBe(201);
    formation[position] = idSchema.parse(result.json()).id;
    if (level > 1) await setLevel(formation[position], level);
  }
  const response = await app.inject({ method: "PUT", url: "/arena/configuration", headers: owner.headers,
    payload: { formation, revision: 0 } });
  expect(response.statusCode).toBe(200);
  await pool.query(`insert into game.arena_ranked_accounts (account_id, rating, peak_rating, remaining_attempts) values ($1, $2, $2, 12)`,
    [owner.id, elo]);
  return { owner, formation };
}

function get(owner: Owner, suffix = "") {
  return app.inject({ method: "GET", url: `/arena/ranked${suffix}`, headers: owner.headers });
}

function challenge(owner: Owner, key: string = randomUUID(), payload = {}) {
  return app.inject({ method: "POST", url: "/arena/ranked", headers: { ...owner.headers, "idempotency-key": key }, payload });
}

async function overview(owner: Owner) {
  const response = await get(owner);
  expect(response.statusCode, response.body).toBe(200);
  return rankedArenaOverview.parse(response.json());
}

async function completed(response: Awaited<ReturnType<typeof challenge>>) {
  expect(response.statusCode, response.body).toBe(201);
  const match = rankedMatch.parse(response.json());
  if (match.status !== "completed") throw new Error(`Partida não concluída: ${match.status}`);
  return match;
}

test("a ranqueada fica desativada por padrão e o perfil novo começa com 12 tentativas", async () => {
  const owner = await newAccount();
  expect(await overview(owner)).toMatchObject({
    rating: 1500, peakRating: 1500, wins: 0, losses: 0, draws: 0,
    remainingAttempts: 12, maxAttempts: 12, nextAttemptInMs: null, pendingMatchId: null,
  });
  expect((await challenge(owner)).statusCode).toBe(409);

  const disabled = await createApp(url, { runners: [], now: () => now });
  try {
    await disabled.init();
    const options = { url: "/arena/ranked", headers: owner.headers };
    expect((await disabled.inject({ ...options, method: "GET" })).statusCode).toBe(404);
    expect((await disabled.inject({
      ...options, method: "POST", headers: { ...owner.headers, "idempotency-key": randomUUID() }, payload: {},
    })).statusCode).toBe(404);
  } finally {
    await disabled.close();
  }
});

test("matchmaking ignora Elo distante, poder incompatível e formação desatualizada sem gastar tentativa", async () => {
  const { owner } = await newTeam(rating, 6);
  await newTeam(rating + policy.maxRatingGap + 1, 6);
  await newTeam(rating, 70);
  const stale = await newTeam(rating, 6);
  await pool.query("update game.characters set deleted_at = $2 where id = $1", [stale.formation.middle, new Date(now)]);
  const key = randomUUID();
  expect((await challenge(owner, key, { defenderId: stale.owner.id })).statusCode).toBe(400);
  const empty = await challenge(owner, key);
  expect(empty.statusCode, empty.body).toBe(409);
  expect(empty.body).toContain("Nenhum adversário elegível");
  expect(await overview(owner)).toMatchObject({ remainingAttempts: 12, rating, pendingMatchId: null });
  expect(rankedMatchList.parse((await get(owner, "/history")).json())).toEqual([]);

  // A formação foi salva com outro nível. O próximo snapshot usa o nível atual.
  const defender = await newTeam(rating + 1, 5);
  const other = await newTeam(rating + 60, 6);
  await setLevel(defender.formation.front, 6);
  const both = await Promise.all([challenge(owner, key), challenge(owner, key)]);
  const first = await completed(both[0] ?? empty);
  expect(await completed(both[1] ?? empty)).toEqual(first);
  expect(first).toMatchObject({ side: "offense", ratingBefore: rating });
  expect(await overview(owner)).toMatchObject({
    remainingAttempts: 11, rating: first.ratingAfter, nextAttemptInMs: policy.attemptIntervalMs, pendingMatchId: null,
  });
  const defense = rankedMatch.parse((await get(defender.owner, `/${first.id}`)).json());
  expect(defense).toMatchObject({
    side: "defense", status: "completed", ratingBefore: rating + 1,
    ratingAfter: 2 * rating + 1 - first.ratingAfter,
    outcome: first.outcome === "victory" ? "defeat" : first.outcome === "defeat" ? "victory" : "draw",
  });
  expect(await overview(defender.owner)).toMatchObject({ remainingAttempts: 12, nextAttemptInMs: null, pendingMatchId: null });
  expect((await get(other.owner, `/${first.id}`)).statusCode).toBe(404);
  expect((await get(other.owner, `/${first.id}/replay`)).statusCode).toBe(404);
  const response = await get(defender.owner, `/${first.id}/replay`);
  expect(response.statusCode, response.body).toBe(200);
  const replay = rankedReplay.parse(response.json());
  expect(replay.combatants).toHaveLength(6);
  expect(replay.combatants.find(({ id }) => id === defender.formation.front)).toMatchObject({ side: "player", level: 6 });
  expect(replay.combatants.find(({ id }) => id === defender.formation.middle)).toHaveProperty("equipmentAppearance");
  expect(response.body).not.toMatch(/"seed"|"condition"|"priority"|"build"|"email"/);
  expect(rankedMatchList.parse((await get(owner, "/history")).json())).toHaveLength(1);
});

test("reserva bloqueia os dois lados e a retomada concorrente liquida uma vez com o snapshot original", async () => {
  const attacker = await newTeam();
  const defender = await newTeam();
  const key = randomUUID();
  const service = app.get(RankedArenaService);
  const reserved = await service.reserve(attacker.owner.id, key);
  expect(rankedMatch.parse((await get(attacker.owner, `/${reserved.id}`)).json())).toMatchObject({ status: "pending" });
  for (const team of [attacker, defender]) {
    expect(await overview(team.owner)).toMatchObject({ remainingAttempts: 12, pendingMatchId: reserved.id });
    const busy = await challenge(team.owner);
    expect(busy.statusCode).toBe(409);
    expect(busy.body).toContain("já está em uma partida");
  }
  // A troca de formação e o nível após a reserva não alteram os combatentes desta partida.
  const mutation = await app.inject({
    method: "PUT", url: "/arena/configuration", headers: defender.owner.headers,
    payload: { formation: { ...defender.formation, front: defender.formation.rear, rear: defender.formation.front }, revision: 1 },
  });
  expect(mutation.statusCode).toBe(200);
  await setLevel(defender.formation.front, 25);
  now += 31_000;
  const restarted = new RankedArenaService(app.get(DatabaseService), () => now, true);
  const [, retry] = await Promise.all([
    restarted.recoverPending(),
    challenge(attacker.owner, key),
  ]);
  const result = await completed(retry);
  expect(result.id).toBe(reserved.id);
  expect(await overview(attacker.owner)).toMatchObject({
    remainingAttempts: 11, nextAttemptInMs: policy.attemptIntervalMs - 31_000, pendingMatchId: null, rating: result.ratingAfter,
  });
  expect(await overview(defender.owner)).toMatchObject({
    remainingAttempts: 12, pendingMatchId: null, rating: 2 * rating - result.ratingAfter,
  });
  const replay = rankedReplay.parse((await get(attacker.owner, `/${result.id}/replay`)).json());
  expect(replay.combatants.find(({ id }) => id === defender.formation.front)).toMatchObject({
    side: "enemy", position: "front", level: 1,
  });
  expect(rankedMatchList.parse((await get(defender.owner, "/history")).json())).toHaveLength(1);
});

test("falha técnica libera os dois lados sem alterar Elo ou tentativas e permite novo desafio", async () => {
  const { owner } = await newTeam();
  const defender = await newTeam();
  const service = app.get(RankedArenaService);
  const key = randomUUID();
  const reserved = await service.reserve(owner.id, key);
  await pool.query("update game.arena_ranked_matches set rules_version = $2 where id = $1", [reserved.id, "unavailable"]);
  now += 31_000;
  await service.recoverPending();
  const replayed = await challenge(owner, key);
  expect(replayed.statusCode).toBe(201);
  expect(rankedMatch.parse(replayed.json())).toMatchObject({ id: reserved.id, status: "failed" });
  for (const participant of [owner, defender.owner]) {
    expect(await overview(participant)).toMatchObject({ rating, wins: 0, losses: 0, draws: 0, remainingAttempts: 12, pendingMatchId: null });
  }
  expect((await get(owner, `/${reserved.id}/replay`)).statusCode).toBe(404);
  const fresh = await completed(await challenge(owner));
  expect(fresh.id).not.toBe(reserved.id);
});

test("bloqueia revanche nos dois sentidos até o limite exato e respeita recarga ofensiva", async () => {
  const a = await newTeam();
  const d = await newTeam();
  const responses = await Promise.all([challenge(a.owner), challenge(d.owner)]);
  expect(responses.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  const blocked = await challenge(d.owner);
  expect(blocked.statusCode).toBe(409);
  now += policy.rematchIntervalMs - 1;
  expect((await challenge(a.owner)).statusCode).toBe(409);
  now += 1;
  await pool.query("update game.arena_ranked_accounts set remaining_attempts = 0, next_attempt_at = $2 where account_id = $1",
    [a.owner.id, new Date(now + 1)]);
  expect((await challenge(a.owner)).body).toContain("sem tentativas");
  now += 1;
  await completed(await challenge(a.owner));
  expect(await overview(a.owner)).toMatchObject({ remainingAttempts: 0, nextAttemptInMs: policy.attemptIntervalMs });
});

test("a janela defensiva recusa a 25ª defesa e libera a mais antiga ao completar 24 horas", async () => {
  const { owner } = await newTeam();
  const defender = await newTeam();
  const filler = await newTeam(rating + 500);
  const service = app.get(RankedArenaService);
  const seed = await service.reserve(owner.id, randomUUID());
  await completed(await challenge(owner, seed.operationKey));
  // Usa o formato de uma partida real para concentrar a janela defensiva sem criar 23 contas.
  now += policy.rematchIntervalMs;
  await pool.query(`insert into game.arena_ranked_matches (
    challenger_id, defender_id, operation_key, status, rules_version, engine_version, content_version, schema_version, input,
    equipment_appearance, challenger_rating, defender_rating, rating_delta, outcome, duration_ms, created_at, settled_at
  ) select $2, defender_id, uuidv7(), status, rules_version, engine_version, content_version, schema_version, input,
    equipment_appearance, challenger_rating, defender_rating, rating_delta, outcome, duration_ms, created_at, settled_at
  from game.arena_ranked_matches cross join generate_series(1, $3) where id = $1`, [seed.id, filler.owner.id, policy.defenseLimit - 1]);
  const blocked = await challenge(owner);
  expect(blocked.statusCode, blocked.body).toBe(409);
  expect(await overview(owner)).toMatchObject({ remainingAttempts: 12 });
  now = epoch + policy.defenseWindowMs - 1;
  expect((await challenge(owner)).statusCode).toBe(409);
  now += 1;
  await completed(await challenge(owner));
  expect(await overview(defender.owner)).toMatchObject({ remainingAttempts: 12 });
});
