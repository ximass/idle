import { randomBytes, randomUUID } from "node:crypto";
import {
  activity,
  characterBuild,
  characterDetail,
  characterSkillProgress,
  encounterReplay,
  session,
} from "@medieval-rpg/contracts";
import { soloReferenceActivityRules, soloReferenceBuilds } from "@medieval-rpg/game-content";
import { experienceForLevel } from "@medieval-rpg/game-engine";
import type { ClassId } from "@medieval-rpg/game-types";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import {
  greenFieldsExpeditionRunner,
  greenFieldsRunner,
  greenFieldsSkillExpeditionRunner,
  greenFieldsSoloReferenceRunner,
} from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 10, 29);
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>>;

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, {
    runners: [
      greenFieldsRunner,
      greenFieldsExpeditionRunner,
      greenFieldsSkillExpeditionRunner,
      greenFieldsSoloReferenceRunner,
    ],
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
  const credentials = {
    email: `${randomUUID()}@example.test`,
    password: randomBytes(18).toString("base64url"),
  };
  expect(
    (await app.inject({ method: "POST", url: "/auth/register", payload: credentials })).statusCode,
  ).toBe(201);
  const login = await app.inject({ method: "POST", url: "/auth/login", payload: credentials });
  const { accessToken } = session.parse(login.json());
  const headers = { authorization: `Bearer ${accessToken}` };
  const created = await app.inject({
    method: "POST",
    url: "/characters",
    headers,
    payload: { name: "Aprendiz", classId, slot: 1 },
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
  expect(initial.availablePoints).toBe(0);
  expect(initial.skills).toContainEqual(expect.objectContaining({ id: "fireball", rank: 0 }));
  expect((await mage.learn("fireball", 1)).statusCode).toBe(400);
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

  await setLevel(mage.id, 3);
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

const action = (skillId: string) => ({ skillId, condition: { kind: "always" } });

test("valida slots e revisão e aplica só a build PvE ao checkpoint da expedição", async () => {
  const mage = await newCharacter(7);
  const loadout = { actions: [action("fireball")], passives: [], revision: 0 };
  expect((await mage.build("pve", loadout)).statusCode).toBe(400);
  const learned = ["fireball", "ice-lance", "ice-prison", "arcane-barrier"];
  for (const skill of learned) expect((await mage.learn(skill, 1)).statusCode).toBe(200);
  expect((await mage.build("pve", { ...loadout, actions: learned.map(action) })).statusCode).toBe(
    400,
  );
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
  expect(first.runnerId).toBe(greenFieldsSoloReferenceRunner.id);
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

  now += 26_000;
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
  expect(encounterReplay.parse(replay.json()).events.length).toBeGreaterThan(0);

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
    const character = await newCharacter(4, classId);
    const { weaponId, actions, passives } = soloReferenceBuilds[classId];
    for (const { skillId } of actions)
      expect((await character.learn(skillId, 1)).statusCode).toBe(200);
    expect(characterSkillProgress.parse((await character.skills()).json()).availablePoints).toBe(0);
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
    expect(runnerId).toBe(greenFieldsSoloReferenceRunner.id);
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
