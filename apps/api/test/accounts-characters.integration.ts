import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import { createApp } from "../src/app.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const databaseUrl = testDatabaseUrl();
const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2_000 });
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const identity = z.object({ id: z.uuidv7() });
const session = z.strictObject({
  accessToken: z.string().regex(/^[\w-]{43}$/),
  tokenType: z.literal("Bearer"),
  expiresAt: z.iso.datetime(),
});

function credentials() {
  return { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
}

function authorization(token: string) {
  return { authorization: `Bearer ${token}` };
}

function request(options: Parameters<NonNullable<typeof app>["inject"]>[0]) {
  if (app === undefined) throw new Error("API de teste indisponível.");
  return app.inject(options);
}

async function signIn(payload: ReturnType<typeof credentials>) {
  const response = await request({ method: "POST", url: "/auth/login", payload: loginCredentials(payload) });
  expect(response.statusCode).toBe(200);
  return session.parse(response.json());
}

async function createAccount() {
  const payload = credentials();
  const response = await request({ method: "POST", url: "/auth/register", payload });
  expect(response.statusCode).toBe(201);
  const { id } = identity.parse(response.json());
  return { id, headers: authorization((await signIn(payload)).accessToken) };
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

test("cadastra e autentica por e-mail normalizado com credenciais protegidas e sessão revogável", async () => {
  const login = credentials();
  const register = (email: string) => request({
    method: "POST", url: "/auth/register", payload: { ...login, email },
  });
  expect(login.username).toMatch(/^[A-Za-z0-9_]{3,16}$/);
  const results = await Promise.all([register(login.email), register(` ${login.email.toUpperCase()} `)]);
  expect(results.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  const account = results.find(({ statusCode }) => statusCode === 201)?.json();
  const { id } = identity.parse(account);
  expect(account).toEqual({ id, email: login.email, username: login.username, createdAt: expect.any(String) });
  const stored = await pool.query<{ password_hash: string }>("select password_hash from game.accounts where id = $1", [id]);
  expect(stored.rows[0]?.password_hash).toMatch(/^\$argon2id\$/);
  expect(stored.rows[0]?.password_hash).not.toContain(login.password);

  const failed = await Promise.all([
    request({ method: "POST", url: "/auth/login", payload: { ...loginCredentials(login), password: "outra senha" } }),
    request({ method: "POST", url: "/auth/login", payload: { ...loginCredentials(login), email: credentials().email } }),
  ]);
  expect(failed.map(({ statusCode }) => statusCode)).toEqual([401, 401]);
  expect(failed[0]?.json()).toEqual(failed[1]?.json());

  const { accessToken, expiresAt } = await signIn({ ...login, email: login.email.toUpperCase() });
  const otherToken = (await signIn(login)).accessToken;
  const tokenHash = createHash("sha256").update(accessToken).digest("hex");
  const sessions = await pool.query<{ token_hash: string; expires_at: Date }>(
    "select token_hash, expires_at from game.account_sessions where account_id = $1", [id],
  );
  expect(sessions.rows).toHaveLength(2);
  expect(sessions.rows).toContainEqual({ token_hash: tokenHash, expires_at: new Date(expiresAt) });
  expect(sessions.rows.some((row) => row.token_hash === accessToken)).toBe(false);
  const me = (token?: string) => request({
    method: "GET", url: "/auth/me", ...(token === undefined ? {} : { headers: authorization(token) }),
  });
  expect((await me()).statusCode).toBe(401);
  expect((await me(accessToken)).json()).toEqual(account);
  expect((await request({ method: "POST", url: "/auth/logout", headers: authorization(accessToken) })).statusCode).toBe(204);
  expect((await me(accessToken)).statusCode).toBe(401);
  expect((await me(otherToken)).statusCode).toBe(200);
  await pool.query(`update game.account_sessions set created_at = now() - interval '25 hours',
    expires_at = now() - interval '1 hour' where account_id = $1 and revoked_at is null`, [id]);
  expect((await me(otherToken)).statusCode).toBe(401);
}, 15_000);

test("exige username válido e único sem distinção de caixa, preservando a grafia, e recusa nomes reservados", async () => {
  // O limite local é de dez cadastros por minuto por IP; cada grupo de oito usa um endereço próprio.
  let sent = 0;
  const register = (payload: Record<string, unknown>) => request({
    method: "POST", url: "/auth/register", payload, remoteAddress: `127.0.9.${10 + Math.floor(sent++ / 8)}`,
  });
  const base = credentials();
  const username = `Heroi_${randomBytes(3).toString("hex")}`;

  const created = await register({ ...base, username });
  expect(created.statusCode).toBe(201);
  const account = created.json();
  expect(account).toEqual({ id: expect.any(String), email: base.email, username, createdAt: expect.any(String) });
  const stored = await pool.query<{ username: string }>("select username from game.accounts where id = $1", [account.id]);
  expect(stored.rows[0]?.username).toBe(username);

  const other = credentials();
  const duplicate = await register({ ...other, username: username.toUpperCase() });
  expect(duplicate.statusCode).toBe(409);
  expect(duplicate.json()).toEqual({ statusCode: 409, error: "Conflict", message: "Nome de usuário já em uso." });
  expect(duplicate.body).not.toContain(base.email);
  expect((await register({ ...other, username: username.toLowerCase() })).statusCode).toBe(409);
  const emailTaken = await register({ ...base, username: uniqueUsername() });
  expect(emailTaken.statusCode).toBe(409);
  expect(emailTaken.json()).toMatchObject({ message: "E-mail já cadastrado." });
  const count = await pool.query("select 1 from game.accounts where lower(username) = lower($1)", [username]);
  expect(count.rowCount).toBe(1);

  for (const reserved of ["admin", "ADMIN", "Suporte", "sistema", "Moderador", "Ferreiro", "MERCADOR", "Receitas", "Ad_min"]) {
    const response = await register({ ...credentials(), username: reserved });
    expect(response.statusCode, reserved).toBe(400);
    expect(response.json()).toMatchObject({ message: "Este nome de usuário é reservado." });
  }
  const invalidUsernames = ["", "ab", "a".repeat(17), "com espaço", "acentuação", "nome-com-hifen", "emoji😀x", " abc ", "abc\n"];
  for (const invalid of invalidUsernames) {
    const response = await register({ ...credentials(), username: invalid });
    expect(response.statusCode, JSON.stringify(invalid)).toBe(400);
  }
  expect((await register({ ...credentials(), username: 123 })).statusCode).toBe(400);
  expect((await register(loginCredentials(credentials()))).statusCode).toBe(400);
  // Formatos de borda com sufixo aleatório, para a suíte poder rodar de novo no mesmo banco: 3 e 16 caracteres e sublinhados.
  const random = (length: number) => randomBytes(length).toString("hex").slice(0, length);
  const edges = [uniqueUsername(), random(3), `a${random(15)}`, `_${random(4)}_`];
  for (const username of edges) {
    expect((await register({ ...credentials(), username })).statusCode, username).toBe(201);
  }
  const rejected = await pool.query("select 1 from game.accounts where username = any($1)", [["", "ab", "admin", "ADMIN"]]);
  expect(rejected.rowCount).toBe(0);
  await expect(pool.query("update game.accounts set username = 'ab' where id = $1", [account.id])).rejects.toThrow(/accounts_username_format_check/);
}, 30_000);

test("o username é imutável pela API e o e-mail só aparece para a própria conta", async () => {
  const remoteAddress = "127.0.9.2";
  const login = credentials();
  const registered = await request({ method: "POST", url: "/auth/register", payload: login, remoteAddress });
  expect(registered.statusCode).toBe(201);
  const token = (await signIn(login)).accessToken;
  const headers = authorization(token);
  const me = await request({ method: "GET", url: "/auth/me", headers });
  expect(me.json()).toEqual({ id: expect.any(String), email: login.email, username: login.username, createdAt: expect.any(String) });

  const attempts = [
    ["PUT", "/auth/me"], ["PATCH", "/auth/me"], ["POST", "/auth/me"], ["PUT", "/auth/username"], ["PATCH", "/auth/username"],
    ["POST", "/auth/username"], ["PATCH", "/accounts/me"], ["PUT", "/accounts/me/username"],
  ] as const;
  for (const [method, url] of attempts) {
    const response = await request({ method, url, headers, payload: { username: "OutroNome" } });
    expect(response.statusCode, `${method} ${url}`).toBe(404);
  }
  const unchanged = await pool.query<{ username: string }>("select username from game.accounts where id = $1", [me.json().id]);
  expect(unchanged.rows[0]?.username).toBe(login.username);

  // Nenhuma outra projeção devolve o e-mail da conta.
  const other = await createAccount();
  const character = await request({ method: "POST", url: "/characters", headers: other.headers, payload: { slot: 1, classId: "warrior" } });
  expect(character.statusCode).toBe(201);
  for (const url of ["/characters", "/arena"]) {
    const response = await request({ method: "GET", url, headers: other.headers });
    expect(response.statusCode, url).toBe(200);
    expect(response.body).not.toMatch(/@example\.test/);
  }
  expect(character.body).not.toMatch(/@example\.test/);
  const failedLogin = await request({ method: "POST", url: "/auth/login", payload: { ...loginCredentials(login), password: "senha incorreta" }, remoteAddress });
  expect(failedLogin.body).not.toContain(login.email);
}, 30_000);

test("isola os personagens por conta, cria builds distintas e libera slot e classe após exclusão lógica", async () => {
  const owner = await createAccount();
  const other = await createAccount();
  const create = (slot: number, classId: string) => request({
    method: "POST", url: "/characters", headers: owner.headers, payload: { slot, classId },
  });
  expect((await request({ method: "GET", url: "/characters" })).statusCode).toBe(401);
  expect((await create(4, "warrior")).statusCode).toBe(400);
  expect((await create(1, "unknown")).statusCode).toBe(400);
  expect((await request({ method: "POST", url: "/characters", headers: owner.headers,
    payload: { slot: 1, classId: "warrior", name: "Nome antigo" } })).statusCode).toBe(400);
  const contenders = await Promise.all([create(1, "warrior"), create(1, "mage")]);
  expect(contenders.map(({ statusCode }) => statusCode).sort()).toEqual([201, 409]);
  const created = contenders.find(({ statusCode }) => statusCode === 201)?.json();
  const { id, classId } = identity.extend({ classId: z.enum(["warrior", "mage"]) }).parse(created);
  expect(created).toMatchObject({ slot: 1, level: 1, experience: "0", attributes: { availablePoints: 0 } });
  expect(created).not.toHaveProperty("name");
  await pool.query("update game.characters set name = $1 where id = $2", ["Nome antigo", id]);
  const builds = z.object({ builds: z.array(identity.extend({
    mode: z.enum(["pve", "pvp"]), revision: z.literal(0), weaponId: z.string(),
    actions: z.tuple([]), passives: z.tuple([]),
  })) }).parse(created).builds;
  expect(builds.map(({ mode }) => mode).sort()).toEqual(["pve", "pvp"]);
  expect(new Set(builds.map((build) => build.id)).size).toBe(2);
  expect(builds.every((build) => build.weaponId === (classId === "mage" ? "apprentice-staff" : "training-sword"))).toBe(true);

  expect((await create(2, classId)).statusCode).toBe(409);
  expect((await create(2, classId === "mage" ? "warrior" : "mage")).statusCode).toBe(201);
  expect((await create(3, "cleric")).statusCode).toBe(201);
  const list = (headers: typeof owner.headers) => request({ method: "GET", url: "/characters", headers });
  expect(z.array(z.object({ slot: z.number() })).parse((await list(owner.headers)).json())).toEqual([
    { slot: 1 }, { slot: 2 }, { slot: 3 },
  ]);
  expect((await list(other.headers)).json()).toEqual([]);
  expect((await list(owner.headers)).body).not.toContain("Nome antigo");

  const url = `/characters/${id}`;
  const zeros = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };
  expect((await request({ method: "GET", url, headers: other.headers })).statusCode).toBe(404);
  expect((await request({ method: "PUT", url: `${url}/attributes`, headers: other.headers, payload: zeros })).statusCode).toBe(404);
  expect((await request({ method: "DELETE", url, headers: other.headers })).statusCode).toBe(404);
  expect((await request({ method: "GET", url, headers: owner.headers })).json()).toEqual(created);
  expect((await request({ method: "DELETE", url, headers: owner.headers })).statusCode).toBe(204);
  expect((await request({ method: "GET", url, headers: owner.headers })).statusCode).toBe(404);

  const history = await pool.query<{ deleted_at: Date; builds: number }>(`
    select c.deleted_at, count(b.id)::int as builds from game.characters as c
    join game.character_builds as b on b.character_id = c.id where c.id = $1 group by c.id`, [id]);
  expect(history.rows).toEqual([{ deleted_at: expect.any(Date), builds: 2 }]);
  const replacement = await create(1, classId);
  expect(replacement.statusCode).toBe(201);
  expect(identity.parse(replacement.json()).id).not.toBe(id);

  await expect(pool.query(`insert into game.characters (account_id, class_id, slot)
    values ($1, 'paladin', 4)`, [owner.id])).rejects.toMatchObject({
    code: "23514", constraint: "characters_slot_range",
  });
}, 15_000);

test("calcula atributos pelo motor e preserva XP e orçamento de pontos sob concorrência e retry", async () => {
  const owner = await createAccount();
  const response = await request({ method: "POST", url: "/characters", headers: owner.headers,
    payload: { classId: "warrior", slot: 1 } });
  expect(response.statusCode).toBe(201);
  const { id } = identity.parse(response.json());
  const url = `/characters/${id}/attributes`;
  const allocate = (payload: { strength: number; vitality: number }) => request({
    method: "PUT", url, headers: owner.headers, payload: { intelligence: 0, agility: 0, spirit: 0, ...payload },
  });
  expect((await allocate({ strength: 1, vitality: 0 })).statusCode).toBe(400);
  await pool.query("update game.characters set level = 3, experience = 9007199254740993 where id = $1", [id]);
  const plans = [{ strength: 4, vitality: 0 }, { strength: 0, vitality: 4 }];
  const attempts = await Promise.all(plans.map(allocate));
  expect(attempts.map(({ statusCode }) => statusCode).sort()).toEqual([200, 400]);

  const accepted = plans[attempts.findIndex(({ statusCode }) => statusCode === 200)];
  if (accepted === undefined) throw new Error("Distribuição vencedora ausente.");
  const saved = await allocate(accepted);
  expect(saved.statusCode).toBe(200);
  expect(saved.json()).toMatchObject({
    level: 3, experience: "9007199254740993",
    attributes: {
      allocated: accepted, availablePoints: 0,
      primaryStats: { strength: 16 + accepted.strength, vitality: 16 + accepted.vitality },
      secondaryStats: { maxHp: 172 + 3 * (16 + accepted.vitality) },
      versions: { engineVersion: "0.1.0-experimental.5", contentVersion: "0.1.0-experimental.7" },
    },
  });
  expect((await allocate({ strength: 0, vitality: 0 })).statusCode).toBe(400);
  await expect(pool.query("update game.characters set allocated_strength = 5 where id = $1", [id]))
    .rejects.toMatchObject({ code: "23514", constraint: "characters_free_points_budget" });
}, 15_000);
