import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { arenaRanking, rankedMatch } from "@medieval-rpg/contracts";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import { createApp } from "../src/app.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const app = await createApp(url, { runners: [] }, { rankedArenaEnabled: true });
const idResponse = z.object({ id: z.uuidv7() });

beforeAll(async () => {
  await migrateTestDatabase(url);
  await app.init();
}, 15_000);
afterAll(async () => {
  try { await app.close(); } finally { await pool.end(); }
});

async function newOwner(remoteAddress: string) {
  const payload = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomUUID() };
  const register = await app.inject({ method: "POST", url: "/auth/register", payload, remoteAddress });
  expect(register.statusCode).toBe(201);
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: loginCredentials(payload), remoteAddress });
  const { accessToken } = z.object({ accessToken: z.string() }).parse(login.json());
  return { id: idResponse.parse(register.json()).id, headers: { authorization: `Bearer ${accessToken}` } };
}

async function newTeam(remoteAddress: string, names: readonly [string, string, string]) {
  const owner = await newOwner(remoteAddress);
  const create = async (slot: number, classId: string, name: string) => {
    const response = await app.inject({ method: "POST", url: "/characters", headers: owner.headers,
      payload: { slot, classId, name } });
    expect(response.statusCode).toBe(201);
    return idResponse.parse(response.json()).id;
  };
  const formation = {
    front: await create(1, "warrior", names[0]),
    middle: await create(2, "mage", names[1]),
    rear: await create(3, "cleric", names[2]),
  };
  const response = await app.inject({ method: "PUT", url: "/arena/configuration", headers: owner.headers,
    payload: { revision: 0, formation } });
  expect(response.statusCode).toBe(200);
  return { ...owner, formation };
}

const path = "/arena/ranked/ranking";

test("liquida a quinta ofensiva uma vez e publica Elo, empate e maior conquista sem dados privados", async () => {
  expect((await app.inject({ method: "GET", url: path })).statusCode).toBe(401);
  const challenger = await newTeam("127.0.41.1", ["Iria do Norte", "Brás", "Celina"]);
  const defender = await newTeam("127.0.41.2", ["Edgar", "Lia", "Aurora"]);
  // Os dois trios só são elegíveis entre si mesmo quando outros testes usam o banco em paralelo.
  const testRating = 2_057_000;
  await pool.query(`insert into game.arena_ranked_accounts (account_id, rating, peak_rating, remaining_attempts, completed_challenges)
    values ($1, $3, $3, 12, 4), ($2, $3, $3, 12, 4)`, [challenger.id, defender.id, testRating]);

  async function ranking(owner: Awaited<ReturnType<typeof newOwner>>, query = "") {
    const response = await app.inject({ method: "GET", url: path + query, headers: owner.headers });
    expect(response.statusCode).toBe(200);
    const body: unknown = response.json();
    const parsed = arenaRanking.parse(body);
    expect(body).toEqual(parsed);
    expect(response.headers["cache-control"]).toBe("no-store");
    return parsed;
  }
  const before = await ranking(challenger);
  expect(before.viewer).toEqual({
    completedChallenges: 4, position: null, rating: testRating, divisionId: null, highestDivisionId: null,
  });
  expect(before.entries.some(({ isViewer }) => isViewer)).toBe(false);
  expect((await app.inject({ method: "GET", url: `${path}?page=0`, headers: challenger.headers })).statusCode).toBe(400);

  const key = randomUUID();
  const play = () => app.inject({ method: "POST", url: "/arena/ranked",
    headers: { ...challenger.headers, "idempotency-key": key }, payload: {} });
  const played = await play();
  expect(played.statusCode).toBe(201);
  const match = rankedMatch.parse(played.json());
  expect(match.status).toBe("completed");
  expect((await play()).json()).toEqual(played.json());
  expect((await ranking(challenger)).viewer).toMatchObject({
    completedChallenges: 5, divisionId: "legendary", highestDivisionId: "legendary",
  });
  expect((await ranking(defender)).viewer).toMatchObject({ completedChallenges: 4, highestDivisionId: null });

  // Deixa os dois rivais qualificados com o mesmo Elo, acima das contas de outros testes.
  await pool.query(`update game.arena_ranked_accounts
    set rating = $3, completed_challenges = 5, highest_division = 7 where account_id in ($1, $2)`,
  [challenger.id, defender.id, testRating]);
  await pool.query("update game.characters set level = 7 where id = $1", [challenger.formation.middle]);
  const tied = await ranking(challenger);
  const opponent = await ranking(defender);
  expect(tied.viewer.position).toEqual(opponent.viewer.position);
  expect(tied.entries.find(({ isViewer }) => isViewer)).toEqual({
    position: tied.viewer.position, rating: testRating, divisionId: "legendary", isViewer: true,
    trio: [{ classId: "warrior", level: 1 }, { classId: "mage", level: 7 }, { classId: "cleric", level: 1 }],
  });

  const removed = await app.inject({ method: "DELETE", url: `/characters/${challenger.formation.front}`, headers: challenger.headers });
  expect(removed.statusCode).toBe(204);
  expect((await ranking(challenger)).entries.find(({ isViewer }) => isViewer)?.trio).toEqual([]);
  await pool.query("update game.arena_ranked_accounts set rating = 1549 where account_id in ($1, $2)", [challenger.id, defender.id]);
  expect((await ranking(challenger)).viewer)
    .toMatchObject({ rating: 1549, divisionId: "bronze", highestDivisionId: "legendary" });
});

test("a migração reconstrói o maior Elo só a partir do quinto desafio e ignora falhas e pendências", async () => {
  const [challenger, defender] = ["019ac9f0-0000-7000-8000-000000000001", "019ac9f0-0000-7000-8000-000000000002"];
  const migration = await readFile(new URL("../drizzle/0013_arena_ranking.sql", import.meta.url), "utf8");
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query(`create temp table arena_ranked_accounts (account_id uuid primary key, rating integer not null);
      create temp table arena_ranked_matches (id integer, challenger_id uuid, defender_id uuid,
        challenger_rating integer, defender_rating integer, rating_delta integer, status text, settled_at integer)`);
    await client.query("insert into pg_temp.arena_ranked_accounts values ($1, 1499), ($2, 2200)", [challenger, defender]);
    await client.query(`insert into pg_temp.arena_ranked_matches values
      (1, $1, $2, 2190, 1499, 10, 'completed', 1),
      (2, $1, $2, 1700, 1499, 0, 'completed', 2),
      (3, $1, $2, 1700, 1499, 0, 'completed', 3),
      (4, $1, $2, 1600, 1499, 0, 'completed', 4),
      (5, $1, $2, 2200, 1499, null, 'failed', 5),
      (6, $1, $2, 1585, 1499, 5, 'completed', 6),
      (7, $2, $1, 1550, 1690, -10, 'completed', 7),
      (8, $2, $1, 2200, 1499, 0, 'completed', 8),
      (9, $2, $1, 2200, 1499, null, 'pending', null)`, [challenger, defender]);
    for (const statement of migration.replaceAll('"game".', '"pg_temp".').split("--> statement-breakpoint")) {
      await client.query(statement);
    }
    const result = await client.query("select completed_challenges, highest_division from pg_temp.arena_ranked_accounts order by account_id");
    expect(result.rows).toEqual([
      { completed_challenges: 5, highest_division: 3 }, { completed_challenges: 2, highest_division: null },
    ]);
  } finally {
    await client.query("rollback");
    client.release();
  }
});
