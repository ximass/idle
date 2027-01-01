import { randomBytes, randomUUID } from "node:crypto";
import {
  activity,
  characterBuild,
  characterDetail,
  characterSkillProgress,
  encounterReplay,
  pointResetQuote,
  session,
} from "@medieval-rpg/contracts";
import { soloReferenceActivityRules, soloReferenceBuilds } from "@medieval-rpg/game-content";
import { experienceForLevel } from "@medieval-rpg/game-engine";
import type { ClassId } from "@medieval-rpg/game-types";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { pacedExpeditionRunners } from "../src/activities/pve-runner.js";
import { loginCredentials, uniqueUsername } from "./username.js";
import { createApp } from "../src/app.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const fields = pacedExpeditionRunners.find((runner) => runner.locationId === "green-fields" && runner.pace === "normal");
if (!fields) throw new Error("Campos Verdes ausente.");
const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 10, 29);
let now = epoch;
let authAddress = 1;
let app: Awaited<ReturnType<typeof createApp>>;

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, {
    runners: pacedExpeditionRunners,
    now: () => now,
  });
  await app.init();
});

beforeEach(() => {
  now = epoch;
});
afterAll(async () => {
  await app?.close();
  await pool.end();
});

async function setLevel(id: string, level: number) {
  const xp = experienceForLevel(level, soloReferenceActivityRules.experienceCurve);
  await pool.query("update game.characters set level = $2, experience = $3 where id = $1", [
    id,
    level,
    xp,
  ]);
}

async function newCharacter(level = 1, classId: ClassId = "mage") {
  const remoteAddress = `127.0.0.${authAddress++}`;
  const credentials = {
    email: `${randomUUID()}@example.test`,
    username: uniqueUsername(),
    password: randomBytes(18).toString("base64url"),
  };
  expect(
    (await app.inject({ method: "POST", url: "/auth/register", payload: credentials, remoteAddress })).statusCode,
  ).toBe(201);
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: loginCredentials(credentials), remoteAddress });
  const { accessToken } = session.parse(login.json());
  const headers = { authorization: `Bearer ${accessToken}` };
  const created = await app.inject({
    method: "POST",
    url: "/characters",
    headers,
    payload: { classId, slot: 1 },
  });
  expect(created.statusCode).toBe(201);
  const detail = characterDetail.parse(created.json());
  if (level !== 1) await setLevel(detail.id, level);
  expect(detail.builds.map(({ actions, passives }) => [actions, passives])).toEqual([
    [[], []],
    [[], []],
  ]);
  const path = `/characters/${detail.id}`;
  return {
    id: detail.id,
    headers,
    path,
    skills: () => app.inject({ method: "GET", url: `${path}/skills`, headers }),
    learn: (skillId: string, rank: number) =>
      app.inject({ method: "PUT", url: `${path}/skills/${skillId}`, headers, payload: { rank } }),
    build: (mode: "pve" | "pvp", payload: object) =>
      app.inject({ method: "PUT", url: `${path}/builds/${mode}`, headers, payload }),
  };
}

test("valida classe e propriedade e serializa gastos concorrentes dentro do orçamento", async () => {
  const mage = await newCharacter();
  const outsider = await newCharacter();
  const initial = characterSkillProgress.parse((await mage.skills()).json());
  expect(initial.availablePoints).toBe(1);
  expect(initial.skills).toContainEqual(expect.objectContaining({ id: "fireball", rank: 0 }));
  expect((await mage.learn("fireball", 2)).statusCode).toBe(400);
  expect((await mage.learn("heal", 1)).statusCode).toBe(400);
  expect((await mage.learn("fireball", 6)).statusCode).toBe(400);
  expect(
    (
      await app.inject({
        method: "PUT",
        url: `${mage.path}/skills/fireball`,
        headers: outsider.headers,
        payload: { rank: 1 },
      })
    ).statusCode,
  ).toBe(404);

  await setLevel(mage.id, 4);
  expect((await mage.learn("fireball", 2)).statusCode).toBe(400);
  await setLevel(mage.id, 5);
  const options = ["fireball", "ice-lance"];
  const attempts = await Promise.all(options.map((skill) => mage.learn(skill, 2)));
  expect(attempts.map(({ statusCode }) => statusCode).sort()).toEqual([200, 400]);
  const trained = options[attempts.findIndex(({ statusCode }) => statusCode === 200)];
  if (trained === undefined) throw new Error("Habilidade aprendida ausente.");
  const progress = characterSkillProgress.parse((await mage.skills()).json());
  expect(progress.availablePoints).toBe(0);
  expect(progress.skills.filter(({ rank }) => rank > 0)).toEqual([
    expect.objectContaining({ id: trained, rank: 2 }),
  ]);
  expect(characterSkillProgress.parse((await mage.learn(trained, 2)).json())).toEqual(progress);
  expect(characterSkillProgress.parse((await mage.learn(trained, 1)).json())).toEqual(progress);
});

// O replay expõe o último trecho concluído. Avança só até o primeiro para observar a ação inicial
// antes que as recargas e a mana se propaguem para o trecho seguinte.
async function finishFirstEncounter(character: Awaited<ReturnType<typeof newCharacter>>, id: string) {
  const { headers } = character;
  for (let step = 0; step < 24; step++) {
    now += 5_000;
    const result = await app.inject({ url: `/activities/${id}`, headers });
    expect(result.statusCode).toBe(200);
    const replay = await app.inject({ url: `/activities/${id}/replay`, headers });
    if (replay.statusCode === 200) return;
    expect(replay.statusCode).toBe(404);
  }
  throw new Error("O primeiro trecho não terminou em dois minutos.");
}

const action = (skillId: string) => ({ skillId, condition: { kind: "always" } });

test("valida slots e revisão e aplica só a build PvE ao checkpoint da expedição", async () => {
  const mage = await newCharacter(25);
  const loadout = { actions: [action("fireball")], passives: [], revision: 0 };
  expect((await mage.build("pve", loadout)).statusCode).toBe(400);
  const learned = ["fireball", "ice-lance", "ice-prison", "arcane-barrier"];
  for (const skill of learned) expect((await mage.learn(skill, 1)).statusCode).toBe(200);
  expect((await mage.build("pve", { ...loadout, actions: [...learned, "meteor"].map(action) })).statusCode).toBe(400);
  expect(
    (await mage.build("pve", { ...loadout, actions: [], passives: ["fireball"] })).statusCode,
  ).toBe(400);
  expect(
    (await mage.build("pve", { ...loadout, actions: [action("fireball"), action("fireball")] }))
      .statusCode,
  ).toBe(400);

  const saved = characterBuild.parse((await mage.build("pve", loadout)).json());
  expect(saved).toMatchObject({ revision: 1, actions: [{ ...action("fireball"), rank: 1 }] });
  expect((await mage.build("pve", { ...loadout, actions: [action("ice-lance")] })).statusCode).toBe(
    409,
  );

  const start = async () => {
    const response = await app.inject({
      method: "POST",
      url: "/activities",
      headers: { ...mage.headers, "idempotency-key": randomUUID() },
      payload: { characterId: mage.id, locationId: "green-fields", reserved: [] },
    });
    expect(response.statusCode).toBe(201);
    return activity.parse(response.json());
  };
  const stored = async (id: string) =>
    (await pool.query("select checkpoint from game.activities where id = $1", [id])).rows[0];
  const status = async (id: string) =>
    activity.parse(
      (await app.inject({ method: "GET", url: `/activities/${id}`, headers: mage.headers })).json(),
    );
  const first = await start();
  expect(first.runnerId).toBe(fields.id);
  expect(await stored(first.id)).toMatchObject({
    checkpoint: {
      character: {
        skillLoadout: {
          actions: saved.actions,
          passives: [],
        },
      },
    },
  });

  await finishFirstEncounter(mage, first.id);
  expect(characterBuild.parse((await mage.build("pve", loadout)).json())).toEqual(saved);
  const pvp = characterBuild.parse(
    (await mage.build("pvp", { ...loadout, actions: [action("ice-lance")] })).json(),
  );
  expect(pvp).toMatchObject({ revision: 1, actions: [{ ...action("ice-lance"), rank: 1 }] });
  expect((await mage.learn("ice-lance", 2)).statusCode).toBe(200);
  expect(await status(first.id)).toMatchObject({ finishedAt: null, stopMs: null });

  expect((await mage.learn("fireball", 2)).statusCode).toBe(200);
  expect((await status(first.id)).finishedAt).not.toBeNull();
  expect(await stored(first.id)).toMatchObject({
    checkpoint: { character: { skillLoadout: { actions: saved.actions } } },
  });
  const replay = await app.inject({
    method: "GET",
    url: `/activities/${first.id}/replay`,
    headers: mage.headers,
  });
  expect(replay.statusCode).toBe(200);
  const { casts, events } = encounterReplay.parse(replay.json());
  expect(casts).toContainEqual(expect.objectContaining({ stage: "start", skillId: "fireball" }));
  expect(casts).toContainEqual(expect.objectContaining({ stage: "complete", skillId: "fireball", name: "Bola de Fogo" }));
  expect(events).toContainEqual(expect.objectContaining({ kind: "attack", skillId: "fireball" }));

  const updated = characterDetail.parse(
    (await app.inject({ method: "GET", url: mage.path, headers: mage.headers })).json(),
  );
  expect(updated.builds).toMatchObject([
    { mode: "pve", revision: 2, actions: [{ skillId: "fireball", rank: 2 }] },
    { mode: "pvp", revision: 2, actions: [{ skillId: "ice-lance", rank: 2 }] },
  ]);
  const second = await start();
  expect(await stored(second.id)).toMatchObject({
    checkpoint: {
      character: {
        skillLoadout: {
          actions: [{ skillId: "fireball", rank: 2 }],
        },
      },
    },
  });

  expect(
    (await mage.build("pve", { ...loadout, revision: 2, actions: [action("ice-lance")] }))
      .statusCode,
  ).toBe(200);
  expect((await status(second.id)).finishedAt).not.toBeNull();
});

test.each(["archer", "rogue", "paladin"] as const)(
  "recruta %s e executa a build solo pela API",
  async (classId) => {
    const character = await newCharacter(15, classId);
    const { weaponId, actions, passives } = soloReferenceBuilds[classId];
    for (const { skillId } of actions)
      expect((await character.learn(skillId, 1)).statusCode).toBe(200);
    expect(characterSkillProgress.parse((await character.skills()).json()).availablePoints).toBe(1);
    const saved = characterBuild.parse(
      (await character.build("pve", { revision: 0, actions, passives })).json(),
    );
    expect(saved).toMatchObject({
      weaponId,
      actions: actions.map((action) => ({ ...action, rank: 1 })),
    });

    const started = await app.inject({
      method: "POST",
      url: "/activities",
      headers: { ...character.headers, "idempotency-key": randomUUID() },
      payload: { characterId: character.id, locationId: "green-fields", reserved: [] },
    });
    expect(started.statusCode).toBe(201);
    const { id, runnerId } = activity.parse(started.json());
    expect(runnerId).toBe(fields.id);
    const { rows } = await pool.query("select checkpoint from game.activities where id = $1", [id]);
    expect(rows[0]).toMatchObject({
      checkpoint: { character: { weaponId, skillLoadout: { actions: saved.actions } } },
    });

    now += 62_000;
    expect(
      (await app.inject({ method: "GET", url: `/activities/${id}`, headers: character.headers }))
        .statusCode,
    ).toBe(200);
    const replay = await app.inject({
      method: "GET",
      url: `/activities/${id}/replay`,
      headers: character.headers,
    });
    expect(replay.statusCode).toBe(200);
    expect(encounterReplay.parse(replay.json()).combatants).toEqual(
      expect.arrayContaining([expect.objectContaining({ classId, side: "player" })]),
    );
  },
);

test("aprende Meteoro no nível 1, combina quatro ativas no PvE e PvP e preserva o replay", async () => {
  const mage = await newCharacter();
  const progress = characterSkillProgress.parse((await mage.skills()).json());
  expect(progress.skills).toHaveLength(10);
  expect(progress.skills).toContainEqual(expect.objectContaining({
    id: "meteor", kind: "active", requiredLevel: 1, rank: 0,
  }));
  expect((await mage.learn("meteor", 1)).statusCode).toBe(200);
  expect((await mage.learn("blizzard", 1)).statusCode).toBe(400);
  await setLevel(mage.id, 40);
  for (const id of ["combustion", "arcane-flow", "ice-armor", "blizzard", "fireball", "ice-lance", "arcane-overload"]) {
    expect((await mage.learn(id, 1)).statusCode).toBe(200);
  }
  expect(characterSkillProgress.parse((await mage.skills()).json()).availablePoints).toBe(1);
  const build = { revision: 0, actions: ["meteor", "blizzard", "arcane-overload", "fireball"].map(action), passives: ["combustion", "arcane-flow"] };
  expect((await mage.build("pve", { ...build, actions: [...build.actions, action("ice-lance")] })).statusCode).toBe(400);
  expect((await mage.build("pve", { ...build, passives: [...build.passives, "ice-armor"] })).statusCode).toBe(400);
  const saved = characterBuild.parse((await mage.build("pve", build)).json());
  expect(saved).toMatchObject({
    actions: build.actions.map((entry) => ({ ...entry, rank: 1 })),
    passives: build.passives.map((skillId) => ({ skillId, rank: 1 })),
  });
  expect((await mage.build("pvp", build)).statusCode).toBe(200);
  const started = await app.inject({
    method: "POST", url: "/activities",
    headers: { ...mage.headers, "idempotency-key": randomUUID() },
    payload: { characterId: mage.id, locationId: "green-fields", reserved: [] },
  });
  expect(started.statusCode).toBe(201);
  const { id, runnerId } = activity.parse(started.json());
  expect(runnerId).toBe(fields.id);
  const { rows } = await pool.query("select checkpoint from game.activities where id = $1", [id]);
  expect(rows[0]).toMatchObject({ checkpoint: { character: {
    skillLoadout: { actions: saved.actions, passives: saved.passives },
  } } });

  await finishFirstEncounter(mage, id);
  expect((await mage.learn("combustion", 2)).statusCode).toBe(200);
  const activityStatus = await app.inject({ method: "GET", url: `/activities/${id}`, headers: mage.headers });
  expect(activity.parse(activityStatus.json()).finishedAt).not.toBeNull();
  const replay = await app.inject({ method: "GET", url: `/activities/${id}/replay`, headers: mage.headers });
  expect(replay.statusCode).toBe(200);
  expect(encounterReplay.parse(replay.json()).casts).toContainEqual(
    expect.objectContaining({ stage: "complete", skillId: "meteor" }),
  );
});

async function seedGold(id: string, balance: number) {
  await pool.query(`
    insert into game.account_wallets (account_id, gold_balance)
    select account_id, $2 from game.characters where id = $1
    on conflict (account_id) do update set gold_balance = excluded.gold_balance
  `, [id, balance]);
}

async function resetMovements(id: string) {
  const { rows } = await pool.query(`
    select reason, amount, balance_after
    from game.characters c
    join game.economy_operations e on e.account_id = c.account_id
    join game.wallet_transactions w on w.operation_id = e.id
    where c.id = $1 and e.kind = 'character-reset'
  `, [id]);
  return rows;
}

type TestCharacter = Awaited<ReturnType<typeof newCharacter>>;

function resetRoutes(character: TestCharacter, kind: "skills" | "attributes") {
  const url = `${character.path}/resets/${kind}`;
  return {
    get: async () => pointResetQuote.parse((await app.inject({ url, headers: character.headers })).json()),
    post: (quote: string, key = randomUUID()) => app.inject({
      url, method: "POST", payload: { quote },
      headers: { ...character.headers, "idempotency-key": key },
    }),
  };
}

async function startResetExpedition(character: TestCharacter) {
  const response = await app.inject({
    method: "POST", url: "/activities",
    headers: { ...character.headers, "idempotency-key": randomUUID() },
    payload: { characterId: character.id, locationId: "green-fields", reserved: [] },
  });
  expect(response.statusCode).toBe(201);
  return activity.parse(response.json());
}

test("redefine habilidades com cotação autoritativa, reembolso dos pontos e débito único", async () => {
  const mage = await newCharacter(10);
  const outsider = await newCharacter();
  const resets = resetRoutes(mage, "skills");
  expect(await resets.get()).toMatchObject({ points: 0, goldCost: "0" });
  expect((await resets.post((await resets.get()).quote)).statusCode).toBe(400);
  expect((await app.inject({ url: `${mage.path}/resets/skills`, headers: outsider.headers })).statusCode).toBe(404);
  expect((await mage.learn("fireball", 2)).statusCode).toBe(200);
  expect((await mage.learn("combustion", 1)).statusCode).toBe(200);
  const build = { revision: 0, actions: [action("fireball")], passives: ["combustion"] };
  for (const mode of ["pve", "pvp"] as const) expect((await mage.build(mode, build)).statusCode).toBe(200);

  const firstQuote = await resets.get();
  expect(firstQuote).toMatchObject({ points: 3, goldCost: "35", goldBalance: "0", affectsPve: true });
  const expedition = await startResetExpedition(mage);
  const rejected = await resets.post(firstQuote.quote);
  expect(rejected.statusCode).toBe(409);
  expect(rejected.json()).toMatchObject({ message: "Ouro insuficiente para redefinir os pontos." });
  const ongoing = await app.inject({ url: `/activities/${expedition.id}`, headers: mage.headers });
  expect(activity.parse(ongoing.json()).finishedAt).toBeNull();
  expect(await resetMovements(mage.id)).toEqual([]);

  await seedGold(mage.id, 100);
  const key = randomUUID();
  const parallel = await Promise.all([
    resets.post(firstQuote.quote, key), resets.post(firstQuote.quote, key),
  ]);
  expect(parallel.map(({ statusCode }) => statusCode)).toEqual([204, 204]);
  expect((await resets.post(firstQuote.quote)).statusCode).toBe(409);
  expect(await resets.get()).toMatchObject({ points: 0, goldCost: "0", goldBalance: "65" });
  const finished = await app.inject({ url: `/activities/${expedition.id}`, headers: mage.headers });
  expect(activity.parse(finished.json()).finishedAt).not.toBeNull();
  expect(characterSkillProgress.parse((await mage.skills()).json()).availablePoints).toBe(3);
  const detail = characterDetail.parse((await app.inject({ url: mage.path, headers: mage.headers })).json());
  expect(detail.builds).toMatchObject([
    { mode: "pve", revision: 2, actions: [], passives: [] },
    { mode: "pvp", revision: 2, actions: [], passives: [] },
  ]);
  expect((await mage.learn("fireball", 2)).statusCode).toBe(200);
  expect((await resets.post(firstQuote.quote, key)).statusCode).toBe(204);
  expect((await resets.post((await resets.get()).quote, key)).statusCode).toBe(409);
  expect(characterSkillProgress.parse((await mage.skills()).json()).availablePoints).toBe(1);
  expect(await resetMovements(mage.id)).toEqual([{ reason: "skill-reset", amount: "-35", balance_after: "65" }]);
});

test("redefine os atributos livres sem apagar habilidades e limita os recursos persistidos", async () => {
  const mage = await newCharacter(5);
  await seedGold(mage.id, 100);
  expect((await mage.learn("fireball", 1)).statusCode).toBe(200);
  expect((await mage.build("pve", { revision: 0, actions: [action("fireball")], passives: [] })).statusCode).toBe(200);
  const original = characterDetail.parse((await app.inject({ url: mage.path, headers: mage.headers })).json());

  const resets = resetRoutes(mage, "attributes");
  const unspent = await resets.get();
  const allocated = { strength: 0, intelligence: 4, vitality: 4, agility: 0, spirit: 0 };
  const allocate = () => app.inject({
    method: "PUT", url: `${mage.path}/attributes`, headers: mage.headers, payload: allocated,
  });
  expect((await allocate()).statusCode).toBe(200);
  const quote = await resets.get();
  expect(quote).toMatchObject({ points: 8, goldCost: "36", goldBalance: "100", affectsPve: true });
  const expedition = await startResetExpedition(mage);
  expect((await resets.post(unspent.quote)).statusCode).toBe(409);
  expect((await resets.post(quote.quote)).statusCode).toBe(204);
  const result = characterDetail.parse((await app.inject({ url: mage.path, headers: mage.headers })).json());
  expect(result).toMatchObject({
    level: original.level, experience: original.experience, builds: original.builds, attributes: original.attributes,
  });
  const { rows } = await pool.query("select hp, mp from game.character_resources where character_id = $1", [mage.id]);
  expect(rows[0]).toEqual({ hp: String(original.resources.hp), mp: String(original.resources.mp) });
  const status = await app.inject({ url: `/activities/${expedition.id}`, headers: mage.headers });
  expect(activity.parse(status.json()).finishedAt).not.toBeNull();
  expect((await allocate()).statusCode).toBe(200);
  expect((await resets.post(quote.quote)).statusCode).toBe(409);
  expect(await resetMovements(mage.id)).toEqual([{ reason: "attribute-reset", amount: "-36", balance_after: "64" }]);
});

test("redefinir habilidades usadas apenas no PvP mantém a expedição em andamento", async () => {
  const mage = await newCharacter();
  await seedGold(mage.id, 25);
  expect((await mage.learn("fireball", 1)).statusCode).toBe(200);
  expect((await mage.build("pvp", { revision: 0, actions: [action("fireball")], passives: [] })).statusCode).toBe(200);
  const expedition = await startResetExpedition(mage);
  const resets = resetRoutes(mage, "skills");
  const quote = await resets.get();
  expect(quote).toMatchObject({ points: 1, goldCost: "25", affectsPve: false });
  expect((await resets.post(quote.quote)).statusCode).toBe(204);
  const ongoing = await app.inject({ url: `/activities/${expedition.id}`, headers: mage.headers });
  expect(activity.parse(ongoing.json()).finishedAt).toBeNull();
  expect(await resets.get()).toMatchObject({ points: 0, goldBalance: "0" });
});
