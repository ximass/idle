import {
  activity as activityDto, encounterReplay, liveActivityScene, locationList,
} from "@medieval-rpg/contracts";
import { calibratedWaveExpeditionRules } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import type { z } from "zod";
import { productionRunners } from "../src/activities/production-runners.js";
import {
  autoPotionExpeditionRunners, fangDenRoomsRunner, greenFieldsWaveRunner, pacedExpeditionRunners,
} from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

// Etapa 3e: ritmo no início da expedição, troca de executores e Covil em salas pela API.

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 20);
const potion = calibratedWaveExpeditionRules.normal.potion.itemId;
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

const runnerId = (locationId: string, pace: string) => `pve-solo:${locationId}:pve-activity-0.1.0-experimental.21-${pace}`;

/** Como a API respondia antes da etapa 3e: o registro até o executor de ondas `.14`. */
const previousRunners = productionRunners.slice(0, productionRunners.indexOf(greenFieldsWaveRunner) + 1);

async function boot(runners: typeof productionRunners) {
  await app?.close();
  app = await createApp(url, { runners, now: () => now });
  await app.init();
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  await boot(productionRunners);
}, 30_000);

afterAll(async () => {
  try {
    await app?.close();
  } finally {
    await pool.end();
  }
});

async function read<T>(owner: Owner, schema: z.ZodType<T>, path: string) {
  const response = await f.get(owner, path);
  expect(response.statusCode, response.body).toBe(200);
  return schema.parse(response.json());
}

async function start(owner: Owner, payload: object, key?: string) {
  const response = await f.post(owner, "/activities", payload, key);
  expect(response.statusCode, response.body).toBe(201);
  return activityDto.parse(response.json());
}

async function refuse(owner: Owner, path: string, payload: object, status: number, message?: string, key?: string) {
  const response = await f.post(owner, path, payload, key);
  expect(response.statusCode, response.body).toBe(status);
  if (message !== undefined) expect(response.json()).toMatchObject({ message });
}

async function stop(owner: Owner, id: string) {
  const response = await f.post(owner, `/activities/${id}/stop`, {}, null);
  expect(response.statusCode, response.body).toBe(200);
  return activityDto.parse(response.json());
}

const newKey = async () => f.newId();

describe("ritmo da expedição", () => {
  test("as localidades publicam os ritmos", async () => {
    const owner = await f.newAccount();
    const locations = await read(owner, locationList, "/activities/locations");
    expect(locations.find(({ id }) => id === "green-fields")?.paces).toEqual(
      [{ id: "cautious", minimumLevel: 1 }, { id: "normal", minimumLevel: 1 }, { id: "aggressive", minimumLevel: 7 }]);
    expect(locations.find(({ id }) => id === "hollow-oak-clearing")?.paces).toBeUndefined();
    expect(locations.find(({ id }) => id === "fang-den")?.encounters.map(({ waves }) => waves)).toEqual([2, 2, 2, 2]);
  });

  test("sem ritmo é o normal, o nível libera o agressivo e pedidos inválidos são recusados", async () => {
    const owner = await f.newAccount();
    const characterId = await f.newCharacter(owner);
    const base = { characterId, locationId: "green-fields" };

    await refuse(owner, "/activities", { ...base, pace: "reckless" }, 400);
    await refuse(owner, "/activities", { ...base, pace: "aggressive" }, 409, "Nível insuficiente para esse ritmo: exige o nível 7.");
    await refuse(owner, "/activities", { ...base, locationId: "hollow-oak-clearing", pace: "normal" }, 400,
      "A localidade não oferece esse ritmo.");
    await refuse(owner, "/activities/trio", {
      formation: { front: characterId, middle: await f.newId(), rear: await f.newId() }, locationId: "fang-den", pace: "normal",
    }, 400);

    const key = await newKey();
    const normal = await start(owner, base, key);
    expect(normal).toMatchObject({ runnerId: runnerId("green-fields", "normal"), pace: "normal" });
    // A mesma operação repetida, com o ritmo implícito ou explícito, devolve a mesma atividade.
    expect((await start(owner, base, key)).id).toBe(normal.id);
    expect((await start(owner, { ...base, pace: "normal" }, key)).id).toBe(normal.id);
    await refuse(owner, "/activities", { ...base, pace: "cautious" }, 409, undefined, key);
    await stop(owner, normal.id);

    for (const pace of ["cautious", "aggressive"] as const) {
      await f.setLevel(characterId, 7);
      const paceKey = await newKey();
      const started = await start(owner, { ...base, pace }, paceKey);
      expect(started).toMatchObject({ runnerId: runnerId("green-fields", pace), pace });
      expect((await start(owner, { ...base, pace }, paceKey)).id).toBe(started.id);
      await refuse(owner, "/activities", base, 409, undefined, paceKey);
      // A procura do trecho leva 4 s.
      now += 8_000;
      const live = await read(owner, liveActivityScene, `/activities/${started.id}/scene`);
      if (live.phase !== "combat") throw new Error(`Esperado combate: ${JSON.stringify(live)}`);
      expect(live.encounter.waves?.total).toBe(4);
      expect((await read(owner, activityDto, `/activities/${started.id}`)).pace).toBe(pace);
      expect((await stop(owner, started.id)).pace).toBe(pace);
    }
  }, 60_000);
});

test("uma atividade aberta antes da troca termina no executor de origem; o novo início usa o atual", async () => {
  await boot(previousRunners);
  const owner = await f.newAccount();
  const green = await f.newCharacter(owner, "warrior", 1);
  const forest = await f.newCharacter(owner, "mage", 2);
  // Níveis acima do local, para as duas sobreviverem à espera.
  await f.setLevel(green, 10);
  await f.setLevel(forest, 20);
  await f.grant(owner.id, { stacks: [{ itemId: potion, quantity: 20n }] });
  const reserved = [{ itemId: potion, quantity: "10" }];
  const outskirtsBefore = autoPotionExpeditionRunners.find(({ locationId }) => locationId === "eldoria-outskirts");
  const open = [
    { expected: greenFieldsWaveRunner.id, payload: { characterId: green, locationId: "green-fields", reserved } },
    { expected: outskirtsBefore?.id, payload: { characterId: forest, locationId: "eldoria-outskirts", reserved } },
  ];
  const started = [];
  for (const { expected, payload } of open) {
    const key = await newKey();
    const activity = await start(owner, payload, key);
    expect(activity.runnerId).toBe(expected);
    started.push({ activity, payload, key });
  }

  now += 45_000;
  await boot(productionRunners);
  now += 45_000;
  for (const { activity, payload, key } of started) {
    // A repetição do início valida a operação gravada com o executor anterior.
    expect((await start(owner, payload, key)).id).toBe(activity.id);
    const done = await stop(owner, activity.id);
    expect(done.runnerId).toBe(activity.runnerId);
    expect(done.endReason).toBe("stopped");
    expect(done.result.victories).toBeGreaterThan(0);
    await read(owner, encounterReplay, `/activities/${activity.id}/replay`);
    const again = await start(owner, payload);
    expect(again).toMatchObject({ runnerId: runnerId(payload.locationId, "normal"), pace: "normal" });
    await stop(owner, again.id);
  }
  const current = pacedExpeditionRunners.filter(({ pace }) => pace === "normal").map(({ id }) => id);
  expect(current).toContain(runnerId("eldoria-outskirts", "normal"));
  await f.expectLedgerMatchesBalances(owner.id);
}, 60_000);

test("o Covil corre em salas: a cena mostra as ondas, a sala paga no fim e o replay a repete", async () => {
  const owner = await f.newAccount();
  const members = [];
  for (const [index, classId] of ["warrior", "paladin", "cleric"].entries()) {
    const characterId = await f.newCharacter(owner, classId, index + 1);
    await f.setLevel(characterId, 12);
    members.push(characterId);
  }
  const [front, middle, rear] = members;
  await f.grant(owner.id, { stacks: [{ itemId: potion, quantity: 30n }] });
  const goldBefore = await f.goldOf(owner);
  const response = await f.post(owner, "/activities/trio",
    { formation: { front, middle, rear }, locationId: "fang-den", reserved: [{ itemId: potion, quantity: "30" }] });
  expect(response.statusCode, response.body).toBe(201);
  const created = activityDto.parse(response.json());
  expect(created.runnerId).toBe(fangDenRoomsRunner.id);
  expect(created.pace).toBeUndefined();

  now += 3_000;
  const live = await read(owner, liveActivityScene, `/activities/${created.id}/scene`);
  if (live.phase !== "combat") throw new Error("Esperado combate.");
  expect(live.stage).toEqual({ index: 0, total: 4 });
  expect(live.encounter.waves?.total).toBe(2);
  expect(live.encounter.combatants.filter(({ side }) => side === "enemy").map(({ id }) => id))
    .toEqual(live.encounter.waves?.presence.map(({ combatantId }) => combatantId));
  // Sala em andamento não paga.
  expect((await read(owner, activityDto, `/activities/${created.id}`)).result).toMatchObject({ gold: "0", victories: 0 });

  now += 60_000;
  const settled = await read(owner, activityDto, `/activities/${created.id}`);
  expect(settled.result.victories).toBeGreaterThan(0);
  expect(BigInt(settled.result.gold)).toBeGreaterThan(0n);
  const replay = await read(owner, encounterReplay, `/activities/${created.id}/replay`);
  expect(replay.waves?.total).toBe(2);
  expect(replay.outcome).toBe("victory");
  const done = await stop(owner, created.id);
  expect(await f.goldOf(owner)).toBe(goldBefore + BigInt(done.result.gold));
  await f.expectLedgerMatchesBalances(owner.id);
}, 60_000);
