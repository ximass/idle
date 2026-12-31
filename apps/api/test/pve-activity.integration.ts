import { randomBytes, randomUUID } from "node:crypto";
import {
  currentInventoryContent, expeditionActivityRules, greenFields, greenFieldsGear, mvpGearActivityRules, mvpGearContent, mvpGearRules, starterPotions, starterWeapons, verticalSliceActivityRules, verticalSliceContent, verticalSliceRules,
} from "@medieval-rpg/game-content";
import { activity as activityDto, activityDropFeed, activityList, capitalCatalog, characterDetail, encounterReplay, equipmentInstance, liveActivityScene, locationList, offlineReport } from "@medieval-rpg/contracts";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { loginCredentials, uniqueUsername } from "./username.js";
import { ActivitiesService } from "../src/activities/activities.service.js";
import { InvalidEncounterInputError } from "../src/activities/pve-encounter-input.js";
import { createPveRunner, fangDenEntryRunner, fangDenGearRunner, fangDenNormalRunner, fangDenRecoveryRunner, fangDenRunResetRunner, fangDenRunner, greenFieldsExpeditionRunner, greenFieldsPartyRunner, greenFieldsRunner } from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { DatabaseService } from "../src/db/database.service.js";
import { activityDurationMs } from "../src/db/schema.js";
import { applyAssetChanges } from "../src/economy/asset-changes.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 10, 29);
const potion = verticalSliceActivityRules.potion.itemId;
const idSchema = z.object({ id: z.uuidv7() });
const activitySchema = z.object({
  id: z.uuidv7(), characterId: z.uuidv7(), runnerId: z.string(), locationId: z.string().nullable(),
  startedAt: z.string(), expiresAt: z.string(), processedMs: z.int(), stopMs: z.int().nullable(), finishedAt: z.string().nullable(),
});
const characterSchema = z.object({
  level: z.int(), experience: z.string(), resources: z.object({ hp: z.int(), mp: z.int() }),
  attributes: z.object({ secondaryStats: z.object({ maxHp: z.int(), physicalDefense: z.int() }) }),
});
let now = epoch;
let authAddress = 1;
let app: Awaited<ReturnType<typeof createApp>> | undefined;

const brutalBoar = createPveRunner({
  rules: verticalSliceActivityRules,
  combatRules: verticalSliceRules,
  location: { ...greenFields, id: "test-boar-den", encounters: [{ ...greenFields.encounters[0], monsterId: "wild-boar" }] },
  content: {
    ...verticalSliceContent,
    monsters: verticalSliceContent.monsters.map((monster) => monster.id !== "wild-boar" ? monster : {
      ...monster, secondaryStats: { ...monster.secondaryStats, physicalAttack: 900, maxHp: 100_000 },
    }),
  },
});

// Drop Raro garantido em cada vitória, para verificar a raridade da liquidação até o inventário.
const rareRunner = createPveRunner({
  rules: { ...mvpGearActivityRules, version: "pve-activity-test-rare.1" },
  combatRules: mvpGearRules,
  location: { ...greenFieldsGear, id: "test-rare-fields", encounters: [{
    ...greenFieldsGear.encounters[0],
    drops: [
      { kind: "equipment", definitionId: "copper-ring", chanceBps: 10_000, rarityWeights: [0, 0, 10_000, 0, 0] },
      { kind: "stack", itemId: "wolf-pelt", chanceBps: 10_000, quantity: 2 },
    ],
  }] },
  content: mvpGearContent,
});

const timeoutRunner = createPveRunner({
  rules: { ...expeditionActivityRules, encounterMaxMs: 1 },
  combatRules: verticalSliceRules,
  location: { ...greenFields, id: "test-timeout-fields" },
  content: verticalSliceContent,
});

const continuousFixture = {
  rules: { ...expeditionActivityRules, version: "pve-activity-test-continuous.1", continuousEncounters: true },
  combatRules: { ...verticalSliceRules, hit: { baseChanceBps: 10_000, minChanceBps: 10_000, maxChanceBps: 10_000 } },
  location: { ...greenFields, id: "test-continuous-fields", encounters: [greenFields.encounters[0]] },
  content: {
    ...verticalSliceContent,
    monsters: verticalSliceContent.monsters.map((monster) => monster.id !== greenFields.encounters[0].monsterId ? monster : {
      ...monster, secondaryStats: { ...monster.secondaryStats, maxHp: 1, physicalAttack: 1 },
    }),
  },
} satisfies Parameters<typeof createPveRunner>[0];
const continuousRunner = createPveRunner(continuousFixture);
const autoPotionRunner = createPveRunner({
  ...continuousFixture,
  location: { ...continuousFixture.location, id: "test-auto-potion-fields" },
  rules: {
    ...continuousFixture.rules, version: "pve-activity-test-potions.1",
    potion: { ...continuousFixture.rules.potion, duringCombat: true },
  },
});

function api() {
  if (app === undefined) throw new Error("API de teste indisponível.");
  return app;
}

async function newAccount() {
  const remoteAddress = `127.0.0.${authAddress++}`;
  const payload = { email: `${randomUUID()}@example.test`, username: uniqueUsername(), password: randomBytes(18).toString("base64url") };
  const register = await api().inject({ method: "POST", url: "/auth/register", payload, remoteAddress });
  expect(register.statusCode).toBe(201);
  const login = await api().inject({ method: "POST", url: "/auth/login", payload: loginCredentials(payload), remoteAddress });
  const { accessToken } = z.object({ accessToken: z.string() }).parse(login.json());
  return { id: idSchema.parse(register.json()).id, headers: { authorization: `Bearer ${accessToken}` } };
}

type Owner = Awaited<ReturnType<typeof newAccount>>;

async function newCharacter(owner: Owner, classId = "warrior", slot = 1) {
  const result = await api().inject({ method: "POST", url: "/characters", headers: owner.headers,
    payload: { classId, slot } });
  expect(result.statusCode).toBe(201);
  return idSchema.parse(result.json()).id;
}

async function grant(accountId: string, input: Omit<Parameters<typeof applyAssetChanges>[2], "operationKey" | "reason">) {
  const key = idSchema.parse((await pool.query("select uuidv7() as id")).rows[0]).id;
  await api().get(DatabaseService).db.transaction((tx) => applyAssetChanges(tx, accountId, {
    ...input, operationKey: key, reason: "test-green-fields",
  }));
}

function startActivity(owner: Owner, payload: object, key: string = randomUUID()) {
  return api().inject({ method: "POST", url: "/activities", headers: { ...owner.headers, "idempotency-key": key }, payload });
}

async function reconcile(owner: Owner, id: string) {
  const result = await api().inject({ method: "GET", url: `/activities/${id}`, headers: owner.headers });
  expect(result.statusCode).toBe(200);
  return activitySchema.parse(result.json());
}

async function characterOf(owner: Owner, id: string) {
  const result = await api().inject({ method: "GET", url: `/characters/${id}`, headers: owner.headers });
  expect(result.statusCode).toBe(200);
  return characterSchema.parse(result.json());
}

async function inventoryOf(owner: Owner) {
  const result = await api().inject({ method: "GET", url: "/inventory", headers: owner.headers });
  return z.object({
    gold: z.string(), stacks: z.array(z.object({ itemId: z.string(), quantity: z.string() })),
    equipment: z.array(equipmentInstance),
  }).parse(result.json());
}

const starterIds: ReadonlySet<string> = new Set(Object.values(starterWeapons));

/** Equipamentos obtidos além das armas iniciais concedidas na criação. */
function obtained<T extends { definitionId: string }>(equipment: readonly T[]): T[] {
  return equipment.filter(({ definitionId }) => !starterIds.has(definitionId));
}

async function stored(id: string) {
  const record = await pool.query("select seed, checkpoint, stop_ms::int from game.activities where id = $1", [id]);
  return z.object({ seed: z.string(), checkpoint: z.json(), stop_ms: z.int().nullable() }).parse(record.rows[0]);
}

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, {
    runners: [
      greenFieldsRunner, greenFieldsPartyRunner, fangDenRunner, fangDenGearRunner, fangDenNormalRunner, fangDenRecoveryRunner, fangDenRunResetRunner, fangDenEntryRunner,
      brutalBoar, timeoutRunner, rareRunner, continuousRunner, autoPotionRunner,
    ],
    now: () => now,
  });
  await app.init();
}, 10_000);

beforeEach(() => {
  now = epoch;
});

afterAll(async () => {
  try { await app?.close(); } finally { await pool.end(); }
});

test("expedição sem descanso mantém o combate ao vivo e reproduz um encontro encadeado", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const response = await startActivity(owner, { characterId, locationId: continuousRunner.locationId });
  expect(response.statusCode).toBe(201);
  const { id } = activityDto.parse(response.json());
  now += 20_000;

  const scene = await api().inject({ method: "GET", url: `/activities/${id}/scene`, headers: owner.headers });
  expect(scene.statusCode).toBe(200);
  const current = liveActivityScene.parse(scene.json());
  expect(current.phase).toBe("combat");
  if (current.phase !== "combat") throw new Error("Encontro em andamento ausente da cena.");
  expect(current.encounter.encounterIndex).toBeGreaterThan(1);
  expect(current.encounter.completed).toBeUndefined();

  const settled = await api().inject({ method: "GET", url: `/activities/${id}`, headers: owner.headers });
  expect(settled.statusCode).toBe(200);
  const activity = activityDto.parse(settled.json());
  expect(activity.finishedAt).toBeNull();
  expect(activity.result.victories).toBe(current.encounter.encounterIndex);

  const replay = await api().inject({ method: "GET", url: `/activities/${id}/replay`, headers: owner.headers });
  expect(replay.statusCode).toBe(200);
  expect(encounterReplay.parse(replay.json())).toMatchObject({
    encounterIndex: current.encounter.encounterIndex - 1, outcome: "victory",
  });
  const storedReplay = await pool.query("select summary -> 'replay' -> 'input' -> 'continuity' as continuity from game.activity_settlements where activity_id = $1", [id]);
  expect(storedReplay.rows).toContainEqual({ continuity: expect.objectContaining({ nextActionMs: expect.any(Number) }) });
});

test("a observação solo entrega o golpe fatal do encontro visto antes e depois de liquidá-lo", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const start = await startActivity(owner, { characterId, locationId: continuousRunner.locationId });
  const { id } = activityDto.parse(start.json());
  const endpoint = `/activities/${id}/scene`;
  const observe = async (watching?: number) => {
    const response = await api().inject({ method: "GET", url: endpoint + (watching === undefined ? "" : `?watchingEncounter=${watching}`), headers: owner.headers });
    expect(response.statusCode).toBe(200);
    return liveActivityScene.parse(response.json());
  };
  // O primeiro inimigo morre com um golpe e o segundo já está em combate no próximo poll.
  now += continuousFixture.rules.searchMs + 1;
  const partial = await observe();
  expect(partial).toMatchObject({ phase: "combat", encounter: { encounterIndex: 0 } });
  let current = partial;
  for (let i = 0; i < 30 && current.phase === "combat" && current.encounter.encounterIndex === 0; ++i) {
    now += 500;
    current = await observe();
  }
  expect(current).toMatchObject({ phase: "combat", encounter: { encounterIndex: 1 } });
  const complete = await observe(0);
  if (complete.phase !== "combat" || partial.phase !== "combat") throw new Error("Faltou o encontro observado.");
  const e = complete.encounter;
  const foe = partial.encounter.combatants.find(c => c.side === "enemy");
  expect(e).toMatchObject({ encounterIndex: 0, completed: true, combatants: partial.encounter.combatants });
  expect(e.events).toEqual(expect.arrayContaining([
    expect.objectContaining({ kind: "attack", atMs: e.durationMs, targetId: foe?.id, hit: true }),
    { kind: "knockout", atMs: e.durationMs, combatantId: foe?.id },
  ]));
  const count = async () => (await pool.query<{ n: number }>("select count(*)::int as n from game.activity_settlements where activity_id = $1", [id])).rows[0]?.n;
  expect(await count()).toBe(0);
  await api().get(ActivitiesService).settleDrops(owner.id, id);
  const settlements = await count();
  expect(settlements).toBe(1);
  expect(await observe(0)).toEqual(complete);
  expect(await observe(1)).toEqual(current);
  expect(await observe(999)).toEqual(current);
  expect(await observe()).toEqual(current);
  expect(await count()).toBe(settlements);
  const outsider = await newAccount();
  expect((await api().inject({ method: "GET", url: endpoint + "?watchingEncounter=0", headers: outsider.headers })).statusCode).toBe(404);
  expect((await api().inject({ method: "GET", url: endpoint + "?watchingEncounter=-1", headers: owner.headers })).statusCode).toBe(400);
  now += 3_001;
  expect(await observe(0)).toEqual(await observe());
});

test("persiste o limiar e liquida poção em andamento sem duplicar o consumo ao reproduzir ou parar", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const hero = await api().inject({ method: "GET", url: `/characters/${characterId}`, headers: owner.headers });
  const { maxHp } = characterDetail.parse(hero.json()).attributes.secondaryStats;
  await pool.query("insert into game.character_resources (character_id, hp, mp) values ($1, $2, 0)",
    [characterId, Math.floor(maxHp * 6 / 10)]);
  await grant(owner.id, { stacks: [{ itemId: potion, quantity: 2n }] });
  const key = randomUUID();
  const payload = {
    characterId, locationId: autoPotionRunner.locationId, potionThresholdPercent: 65,
    reserved: [{ itemId: potion, quantity: "2" }],
  };
  expect((await startActivity(owner, { ...payload, potionThresholdPercent: 101 }, key)).statusCode).toBe(400);
  const started = await startActivity(owner, payload, key);
  expect(started.statusCode).toBe(201);
  const { id } = activityDto.parse(started.json());
  expect((await startActivity(owner, { ...payload, potionThresholdPercent: 60 }, key)).statusCode).toBe(409);
  const base = now;
  now += continuousFixture.rules.searchMs + 1;
  const scene = await api().inject({ method: "GET", url: `/activities/${id}/scene`, headers: owner.headers });
  expect(scene.statusCode).toBe(200);
  const healing = { kind: "heal", atMs: 0, sourceId: characterId, targetId: characterId, amount: Math.floor(maxHp * 4 / 10) };
  expect(liveActivityScene.parse(scene.json())).toMatchObject({ phase: "combat", encounter: { events: [healing] } });

  const settled = await api().inject({ method: "GET", url: `/activities/${id}`, headers: owner.headers });
  expect(settled.statusCode).toBe(200);
  expect(activityDto.parse(settled.json()).result.consumed).toEqual([{ itemId: potion, quantity: "1" }]);
  const checkpointSchema = z.object({
    potionThresholdBps: z.literal(6_500),
    phase: z.object({ combat: z.object({
      potionsUsed: z.literal("1"),
      combatants: z.array(z.object({ combatantId: z.string(), nextActionAtMs: z.int().optional() })),
    }) }),
  });
  const checkpoint = checkpointSchema.parse((await stored(id)).checkpoint);
  const nextActionMs = checkpoint.phase.combat.combatants.find(({ combatantId }) => combatantId === characterId)?.nextActionAtMs;
  if (nextActionMs === undefined) throw new Error("Ataque inicial ausente.");
  now = base + continuousFixture.rules.searchMs + nextActionMs + 1;
  const stop = await api().inject({ method: "POST", url: `/activities/${id}/stop`, headers: owner.headers });
  expect(stop.statusCode).toBe(200);
  expect(activityDto.parse(stop.json()).result).toMatchObject({
    victories: 1, consumed: [{ itemId: potion, quantity: "1" }], returned: [{ itemId: potion, quantity: "1" }],
  });
  const replay = await api().inject({ method: "GET", url: `/activities/${id}/replay`, headers: owner.headers });
  expect(replay.statusCode).toBe(200);
  expect(encounterReplay.parse(replay.json()).events[0]).toEqual(healing);
});

test("cena e liquidação mantêm o encontro aberto no prazo exato até uma parada no mesmo instante", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  const created = await startActivity(owner, { characterId, locationId: timeoutRunner.locationId });
  expect(created.statusCode).toBe(201);
  const { id } = activityDto.parse(created.json());
  const cutoff = expeditionActivityRules.searchMs + 1;
  now += cutoff;
  const get = (suffix = "") => api().inject({ method: "GET", url: `/activities/${id}${suffix}`, headers: owner.headers });
  const scene = await get("/scene");
  expect(scene.statusCode).toBe(200);
  expect(liveActivityScene.parse(scene.json())).toMatchObject({ phase: "combat", encounter: { durationMs: 1 } });

  const open = await get();
  expect(open.statusCode).toBe(200);
  expect(activityDto.parse(open.json())).toMatchObject({ processedMs: cutoff, result: { draws: 0, interrupted: 0 } });
  const closed = await api().inject({ method: "POST", url: `/activities/${id}/stop`, headers: owner.headers });
  expect(closed.statusCode).toBe(200);
  expect(activityDto.parse(closed.json())).toMatchObject({
    processedMs: cutoff, endReason: "stopped", result: { draws: 0, interrupted: 1, experience: "0", gold: "0" },
  });
  expect((await get("/replay")).statusCode).toBe(404);
});

test("o novo executor mantém o prazo, o replay e a chave idempotente da atividade anterior", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner, "mage");
  const operationKey = randomUUID();
  const payload = { characterId, locationId: greenFields.id };
  const legacyResponse = await startActivity(owner, payload, operationKey);
  expect(legacyResponse.statusCode).toBe(201);
  const legacy = activitySchema.parse(legacyResponse.json());

  const upgraded = new ActivitiesService(api().get(DatabaseService), {
    runners: [greenFieldsRunner, greenFieldsExpeditionRunner], now: () => now,
  });
  expect(await upgraded.startAtLocation(owner.id, { ...payload, operationKey }))
    .toMatchObject({ id: legacy.id, runnerId: greenFieldsRunner.id, expiresAt: new Date(legacy.expiresAt) });
  now = epoch + 120_000;
  expect(await upgraded.reconcile(owner.id, legacy.id))
    .toMatchObject({ id: legacy.id, runnerId: greenFieldsRunner.id, processedMs: 120_000,
      expiresAt: new Date(epoch + activityDurationMs), finishedAt: null });
  expect(encounterReplay.parse(await upgraded.replay(owner.id, legacy.id)).activityId).toBe(legacy.id);
  await upgraded.stop(owner.id, legacy.id);
  expect(await upgraded.startAtLocation(owner.id, { ...payload, operationKey: randomUUID() }))
    .toMatchObject({ runnerId: greenFieldsExpeditionRunner.id, expiresAt: null, finishedAt: null });
}, 15_000);

test("Campos Verdes liquida 12 horas segmentadas como a execução contínua, com nível, poções e loot", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  await grant(owner.id, { stacks: [{ itemId: potion, quantity: 7n }] });
  const key = randomUUID();
  const payload = { characterId, locationId: greenFields.id, reserved: [{ itemId: potion, quantity: "5" }] };
  const created = await startActivity(owner, payload, key);
  expect(created.statusCode).toBe(201);
  const started = activitySchema.parse(created.json());
  expect(started).toMatchObject({ locationId: greenFields.id, runnerId: greenFieldsRunner.id, processedMs: 0 });
  expect(activitySchema.parse((await startActivity(owner, payload, key)).json()).id).toBe(started.id);
  expect((await startActivity(owner, payload)).statusCode).toBe(409);
  const listed = await api().inject({ method: "GET", url: "/activities", headers: owner.headers });
  expect(z.array(activitySchema).parse(listed.json()).map(({ id }) => id)).toEqual([started.id]);
  // 7 concedidas e 5 iniciais (D-348), menos 5 reservadas.
  expect((await inventoryOf(owner)).stacks).toEqual([{ itemId: potion, quantity: "7" }]);

  const initial = await stored(started.id);
  const expected = greenFieldsRunner.advance({
    checkpoint: initial.checkpoint, seed: initial.seed, fromMs: 0, toMs: activityDurationMs, closing: true,
    reserved: [{ itemId: potion, quantity: 5n }],
  });

  for (const elapsed of [1, 777_777, 3_600_000, 18_000_123]) {
    now = epoch + elapsed;
    expect((await reconcile(owner, started.id)).processedMs).toBe(elapsed);
    const progress = await characterOf(owner, characterId);
    expect(BigInt(progress.experience)).toBeGreaterThanOrEqual(0n);
  }
  now = epoch + activityDurationMs + 5_000;
  const finished = await reconcile(owner, started.id);
  expect(finished).toMatchObject({ processedMs: activityDurationMs, stopMs: null, finishedAt: new Date(now).toISOString() });
  expect((await stored(started.id)).checkpoint).toEqual(expected.checkpoint);

  const character = await characterOf(owner, characterId);
  expect(character.level).toBe(expected.level);
  expect(character.level).toBeGreaterThanOrEqual(8);
  expect(character.experience).toBe(expected.experience.toString());
  expect(character.resources).toEqual(expected.resources);
  const used = expected.consumed[0]?.quantity ?? 0n;
  expect(used).toBeGreaterThan(0n);
  const dropped = expected.loot.find(({ itemId }) => itemId === potion)?.quantity ?? 0n;
  const inventory = await inventoryOf(owner);
  expect(inventory.gold).toBe(expected.gold.toString());
  expect(inventory.stacks).toEqual(expected.loot.map(({ itemId, quantity }) => ({
    itemId, quantity: (itemId === potion ? quantity + 2n + 5n + starterPotions.quantity - used : quantity).toString(),
  })));
  expect(obtained(inventory.equipment).map(({ definitionId }) => definitionId)).toEqual(expected.equipmentGrants);
  expect(dropped).toBeGreaterThan(0n);
  const report = await pool.query<{ summary: { totals?: { victories: number } } }>(
    "select summary from game.activity_settlements where activity_id = $1", [started.id]);
  const victories = report.rows.reduce((sum, { summary }) => sum + (summary.totals?.victories ?? 0), 0);
  expect(victories).toBe(expected.totals?.victories);
  // O resultado agregado ignora o replay gravado em cada liquidação, mas continua igual à soma das linhas.
  const withReplay = await pool.query("select 1 from game.activity_settlements where activity_id = $1 and summary ? 'replay'", [started.id]);
  expect(withReplay.rowCount).toBeGreaterThan(1);
  const summed = await pool.query<{ experience: string; gold: string }>(
    `select sum((summary ->> 'experience')::numeric)::text as experience, sum((summary ->> 'gold')::numeric)::text as gold
     from game.activity_settlements where activity_id = $1`, [started.id]);
  const aggregate = await api().inject({ method: "GET", url: `/activities/${started.id}`, headers: owner.headers });
  expect(z.object({ result: z.object({ experience: z.string(), gold: z.string(), victories: z.int() }) }).parse(aggregate.json()).result)
    .toEqual({ experience: summed.rows[0]?.experience, gold: summed.rows[0]?.gold, victories: expected.totals?.victories });
  const replayed = await api().inject({ method: "GET", url: `/activities/${started.id}/replay`, headers: owner.headers });
  expect(replayed.statusCode).toBe(200);
  expect(z.object({ events: z.array(z.unknown()).min(1) }).parse(replayed.json()).events.length).toBeGreaterThan(0);
  expect(z.array(activitySchema).parse((await api().inject({ method: "GET", url: "/activities", headers: owner.headers })).json()))
    .toEqual([]);
}, 60_000);

test("valida localidade, reservas, chave idempotente e propriedade do personagem", async () => {
  const owner = await newAccount();
  const other = await newAccount();
  const characterId = await newCharacter(owner, "cleric");
  await grant(owner.id, { stacks: [{ itemId: "wolf-pelt", quantity: 3n }] });
  const base = { characterId, locationId: greenFields.id, reserved: [] };
  expect((await startActivity(owner, { ...base, locationId: "unknown-place" })).statusCode).toBe(404);
  expect((await startActivity(owner, { ...base, reserved: [{ itemId: "wolf-pelt", quantity: "1" }] })).statusCode).toBe(400);
  expect((await startActivity(owner, { ...base, reserved: [{ itemId: potion, quantity: "0" }] })).statusCode).toBe(400);
  // Uma acima das poções iniciais (D-348), que são o estoque da conta.
  const beyondStock = (starterPotions.quantity + 1n).toString();
  expect((await startActivity(owner, { ...base, reserved: [{ itemId: potion, quantity: beyondStock }] })).statusCode).toBe(409);
  expect((await api().inject({ method: "POST", url: "/activities", headers: owner.headers, payload: base })).statusCode).toBe(400);
  expect((await startActivity(other, base)).statusCode).toBe(404);
  const started = activitySchema.parse((await startActivity(owner, base)).json());
  expect((await api().inject({ method: "GET", url: `/activities/${started.id}`, headers: other.headers })).statusCode).toBe(404);

  now += 90_000;
  const stop = await api().inject({ method: "POST", url: `/activities/${started.id}/stop`, headers: owner.headers });
  expect(stop.statusCode).toBe(200);
  expect(activitySchema.parse(stop.json())).toMatchObject({ processedMs: 90_000, stopMs: 90_000 });
  expect((await inventoryOf(owner)).stacks).toContainEqual({ itemId: "wolf-pelt", quantity: expect.any(String) });
});

test("botas da versão atual aplicam atributos e encerram a atividade; a versão histórica permanece sem atributos", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  await pool.query("update game.characters set level = 2, experience = 50 where id = $1", [characterId]);
  await grant(owner.id, { equipmentGrants: ["training-boots"] });
  const [starter, current] = (await inventoryOf(owner)).equipment;
  expect(starter).toMatchObject({ definitionId: starterWeapons.warrior, definitionVersion: currentInventoryContent.version });
  expect(current).toMatchObject({ definitionId: "training-boots", definitionVersion: currentInventoryContent.version });
  const historic = idSchema.parse((await pool.query(
    "insert into game.equipment_instances (account_id, definition_id, definition_version) values ($1, 'training-boots', $2) returning id",
    [owner.id, "inventory-0.1.0-experimental.1"],
  )).rows[0]).id;
  const before = await characterOf(owner, characterId);
  const started = activitySchema.parse((await startActivity(owner, { characterId, locationId: greenFields.id })).json());
  now += 200_000;

  const equip = (equipmentId: string) => api().inject({ method: "PUT", url: `/characters/${characterId}/equipment/feet`,
    headers: { ...owner.headers, "idempotency-key": randomUUID() }, payload: { equipmentId } });
  expect((await equip(current?.id ?? "")).statusCode).toBe(204);
  expect(await reconcile(owner, started.id)).toMatchObject({ processedMs: 200_000, stopMs: 200_000 });
  const equipped = await characterOf(owner, characterId);
  expect(equipped.attributes.secondaryStats).toEqual({
    maxHp: before.attributes.secondaryStats.maxHp + 20,
    physicalDefense: before.attributes.secondaryStats.physicalDefense + 4,
  });
  expect(equipped.resources.hp).toBeLessThanOrEqual(equipped.attributes.secondaryStats.maxHp);

  const restarted = activitySchema.parse((await startActivity(owner, { characterId, locationId: greenFields.id })).json());
  const checkpoint = z.object({ character: z.object({ modifiers: z.array(z.unknown()) }) })
    .parse((await stored(restarted.id)).checkpoint);
  // Os dois modificadores das botas e o ataque base da arma inicial (D-314).
  expect(checkpoint.character.modifiers).toHaveLength(3);
  const starterAppearance = [{ slot: "main-hand", definitionId: starter?.definitionId, definitionVersion: starter?.definitionVersion }];
  const equipmentAppearance = [
    ...starterAppearance, { slot: "feet", definitionId: "training-boots", definitionVersion: current?.definitionVersion },
  ];
  const sceneUrl = `/activities/${restarted.id}/scene`;
  const observe = async () => {
    const response = await api().inject({ method: "GET", url: sceneUrl, headers: owner.headers });
    expect(response.statusCode).toBe(200);
    return liveActivityScene.parse(response.json());
  };
  now += 1_000;
  expect(await observe()).toMatchObject({ equipmentAppearance });

  now += 80_000;
  expect((await equip(historic)).statusCode).toBe(204);
  expect((await characterOf(owner, characterId)).attributes.secondaryStats).toEqual(before.attributes.secondaryStats);
  const replay = async (activityId: string) => {
    const response = await api().inject({ method: "GET", url: `/activities/${activityId}/replay`, headers: owner.headers });
    expect(response.statusCode).toBe(200);
    return encounterReplay.parse(response.json());
  };
  expect((await replay(started.id)).combatants.find(({ id }) => id === characterId)?.equipmentAppearance).toEqual(starterAppearance);
  expect((await replay(restarted.id)).combatants.find(({ id }) => id === characterId)?.equipmentAppearance).toEqual(equipmentAppearance);
  await pool.query("update game.activity_participants set equipment_appearance = null where activity_id = $1", [restarted.id]);
  expect((await replay(restarted.id)).combatants.find(({ id }) => id === characterId)?.equipmentAppearance).toBeUndefined();
}, 20_000);

test("três derrotas consecutivas encerram a atividade antes do prazo e liberam o personagem", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner, "mage");
  await grant(owner.id, { stacks: [{ itemId: potion, quantity: 2n }] });
  const started = activitySchema.parse((await startActivity(owner, {
    characterId, locationId: "test-boar-den", reserved: [{ itemId: potion, quantity: "2" }],
  })).json());
  now += 3_600_000;
  const ended = await reconcile(owner, started.id);
  expect(ended.finishedAt).toBe(new Date(now).toISOString());
  expect(ended.stopMs).toBe(ended.processedMs);
  expect(ended.processedMs).toBeLessThan(600_000);
  expect((await stored(started.id)).stop_ms).toBe(ended.processedMs);
  const periods = await pool.query<{ closing: boolean; summary: { totals: { defeats: number }; experience: string } }>(
    "select closing, summary from game.activity_settlements where activity_id = $1 order by from_ms", [started.id]);
  expect(periods.rows).toEqual([{ closing: true, summary: expect.objectContaining({ experience: "0", totals: expect.objectContaining({ defeats: 3 }) }) }]);
  const character = await characterOf(owner, characterId);
  expect(character).toMatchObject({ level: 1, experience: "0", resources: { hp: 0 } });
  // As 2 devolvidas e as 5 iniciais (D-348).
  expect((await inventoryOf(owner)).stacks).toEqual([{ itemId: potion, quantity: "7" }]);

  const again = await startActivity(owner, { characterId, locationId: greenFields.id });
  expect(again.statusCode).toBe(201);
  now += 1;
  const recovering = z.object({ phase: z.object({ kind: z.string(), cause: z.string().optional() }) });
  await reconcile(owner, activitySchema.parse(again.json()).id);
  expect(recovering.parse((await stored(activitySchema.parse(again.json()).id)).checkpoint).phase)
    .toEqual({ kind: "recovering", cause: "defeat" });
}, 20_000);

test("replay valida em runtime a entrada de encontro lida do banco", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner, "mage");
  const started = activitySchema.parse((await startActivity(owner, { characterId, locationId: "test-boar-den" })).json());
  now += 3_600_000;
  await reconcile(owner, started.id);
  const url = `/activities/${started.id}/replay`;
  expect((await api().inject({ method: "GET", url, headers: owner.headers })).statusCode).toBe(200);

  const row = await pool.query("select id, summary -> 'replay' as replay from game.activity_settlements where activity_id = $1 and summary ? 'replay' order by to_ms desc limit 1", [started.id]);
  const { input } = z.object({ input: z.record(z.string(), z.json()) }).parse(row.rows[0]?.replay);
  const { players: _players, ...withoutPlayers } = input;
  const base = { encounterIndex: 0, monsterId: "wild-boar", startedAtMs: 0, durationMs: 1, outcome: "defeat" as const };
  expect(() => brutalBoar.replay?.({ ...base, input: { ...input, players: [] } })).toThrow(InvalidEncounterInputError);
  expect(() => brutalBoar.replay?.({ ...base, input: withoutPlayers })).toThrow(InvalidEncounterInputError);
  expect(() => brutalBoar.replay?.({ ...base, input: null })).toThrow(/Entrada de encontro gravada inválida/);

  await pool.query("update game.activity_settlements set summary = jsonb_set(summary, '{replay,input,players}', '[]') where id = $1", [row.rows[0]?.id]);
  expect((await api().inject({ method: "GET", url, headers: owner.headers })).statusCode).toBe(503);
}, 20_000);

test("a cena acompanha o encontro aberto, respeita o corte e não liquida cada consulta", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  await grant(owner.id, { equipmentGrants: ["training-sword"] });
  const sword = (await inventoryOf(owner)).equipment.find(({ definitionId }) => definitionId === "training-sword");
  if (sword === undefined) throw new Error("Espada de teste indisponível.");
  const equipped = await api().inject({ method: "PUT", url: `/characters/${characterId}/equipment/main-hand`,
    headers: { ...owner.headers, "idempotency-key": randomUUID() }, payload: { equipmentId: sword.id } });
  expect(equipped.statusCode).toBe(204);
  const equipmentAppearance = [{ slot: "main-hand", definitionId: sword.definitionId, definitionVersion: sword.definitionVersion }];
  const started = activitySchema.parse((await startActivity(owner, { characterId, locationId: greenFields.id })).json());
  const url = `/activities/${started.id}/scene`;
  const observe = async () => {
    const response = await api().inject({ method: "GET", url, headers: owner.headers });
    expect(response.statusCode).toBe(200);
    expect(response.body).not.toMatch(/"(seed|checkpoint|random|input|outcome)"/);
    return liveActivityScene.parse(response.json());
  };
  const stranger = await newAccount();
  expect((await api().inject({ method: "GET", url, headers: stranger.headers })).statusCode).toBe(404);
  const before = await stored(started.id);
  now += 1000;
  expect(await observe()).toEqual({ phase: "searching", remainingMs: 4000, equipmentAppearance });
  now += 6200;
  const first = await observe();
  if (first.phase !== "combat") throw new Error("Esperado primeiro encontro.");
  expect(first.encounter.combatants.find(({ id }) => id === characterId)?.equipmentAppearance).toEqual(equipmentAppearance);
  expect(first.encounter.encounterIndex).toBe(0);
  expect(first.encounter.durationMs).toBe(2200);
  expect(first.encounter.events.length).toBeGreaterThan(0);
  expect(first.encounter.events.every(event => event.atMs < 2200)).toBe(true);
  expect(await observe()).toEqual(first);
  expect(await stored(started.id)).toEqual(before);
  await reconcile(owner, started.id);
  expect(await observe()).toEqual(first);
  await api().inject({ method: "POST", url: `/activities/${started.id}/stop`, headers: owner.headers });
  expect(await observe()).toEqual({ phase: "finished" });
});

function startTrio(owner: Owner, payload: object, key = randomUUID()) {
  return api().inject({ method: "POST", url: "/activities/trio", headers: { ...owner.headers, "idempotency-key": key }, payload });
}

async function trioOf(owner: Owner) {
  const front = await newCharacter(owner, "rogue", 1);
  const middle = await newCharacter(owner, "mage", 2);
  const rear = await newCharacter(owner, "archer", 3);
  await pool.query("update game.characters set level = 8, experience = 7000 where account_id = $1", [owner.id]);
  await pool.query("update game.characters set level = 9, experience = 10200 where id = $1", [middle]);
  return { front, middle, rear };
}

test("valida a formação e não reserva personagens nem poções quando um integrante está ocupado", async () => {
  const owner = await newAccount();
  const formation = await trioOf(owner);
  const outsider = await newAccount();
  const other = await newCharacter(outsider);
  const locationId = "fang-den";
  await grant(owner.id, { stacks: [{ itemId: potion, quantity: 3n }] });

  // D-290: Campos Verdes em trio só liquida atividades existentes; a dungeon é a única atividade em trio.
  const locations = locationList.parse((await api().inject({ method: "GET", url: "/activities/locations", headers: owner.headers })).json());
  const trio = locations.filter(({ mode }) => mode === "trio");
  expect(trio.map(({ encounters: _, ...rest }) => rest)).toEqual([
    { id: "fang-den", mode: "trio", minimumLevel: 6, reservableItems: [potion], dungeon: { stages: 4 } },
  ]);
  // O mapa publica as etapas em ordem fixa, sem XP (D-290), e o chefe com os drops garantidos.
  const stages = trio[0]?.encounters ?? [];
  expect(stages.map(({ stage, boss, chanceBps, experience }) => ({ stage, boss, chanceBps, experience }))).toEqual([
    { stage: 1, boss: undefined, chanceBps: 10_000, experience: 0 },
    { stage: 2, boss: undefined, chanceBps: 10_000, experience: 0 },
    { stage: 3, boss: undefined, chanceBps: 10_000, experience: 0 },
    { stage: 4, boss: true, chanceBps: 10_000, experience: 0 },
  ]);
  expect(stages[3]).toMatchObject({
    monsters: [{ id: "ancient-tusk", level: 9 }, { id: "den-wolf", level: 6 }, { id: "den-wolf", level: 6 }],
    gold: { min: 80, max: 134 },
  });
  expect(stages[3]?.drops).toContainEqual({ kind: "stack", itemId: "ancient-tusk-fragment", chanceBps: 10_000, quantity: 2 });
  expect(stages[3]?.drops).toContainEqual({ kind: "equipment", itemId: "ancient-tusk-helm", chanceBps: 600, quantity: 1 });
  const field = locations.find(({ id }) => id === "green-fields");
  expect(field?.encounters.map(({ monsters, chanceBps }) => [monsters.map(({ id }) => id), chanceBps])).toEqual([
    [["wild-wolf"], 7_000], [["wild-boar"], 3_000],
  ]);
  expect((await startTrio(owner, { locationId: "green-fields-trio", formation })).statusCode).toBe(404);
  await pool.query("update game.characters set level = 5, experience = 1500 where id = $1", [formation.rear]);
  expect((await startTrio(owner, { locationId, formation })).statusCode).toBe(409);
  await pool.query("update game.characters set level = 8, experience = 7000 where id = $1", [formation.rear]);

  expect((await startTrio(owner, { locationId, formation: { front: formation.front, rear: formation.rear } })).statusCode).toBe(400);
  expect((await startTrio(owner, { locationId, formation: { ...formation, middle: formation.front } })).statusCode).toBe(400);
  expect((await startTrio(owner, { locationId, formation: { ...formation, middle: other } })).statusCode).toBe(404);
  expect((await startTrio(owner, { locationId: "green-fields", formation })).statusCode).toBe(404);
  expect((await startActivity(owner, { locationId, characterId: formation.front })).statusCode).toBe(404);

  const solo = await startActivity(owner, { characterId: formation.middle, locationId: "green-fields" });
  expect(solo.statusCode).toBe(201);
  expect((await startTrio(owner, { locationId, formation, reserved: [{ itemId: potion, quantity: "3" }] })).statusCode).toBe(409);
  const active = activityList.parse((await api().inject({ method: "GET", url: "/activities", headers: owner.headers })).json());
  expect(active.map(({ characterId }) => characterId)).toEqual([formation.middle]);
  // As 3 concedidas seguem na conta, além das poções iniciais dos três heróis (D-348).
  expect((await inventoryOf(owner)).stacks.find(({ itemId }) => itemId === potion)?.quantity)
    .toBe((3n + 3n * starterPotions.quantity).toString());
});

test("liquida a dungeon uma vez, sem XP, preserva formações no replay e encerra os três ao alterar a build PvE", async () => {
  const owner = await newAccount();
  const formation = await trioOf(owner);
  await grant(owner.id, {
    stacks: [{ itemId: potion, quantity: 3n }], equipmentGrants: ["training-boots", "training-boots", "training-boots"],
  });
  const boots = obtained((await inventoryOf(owner)).equipment);
  for (const [index, characterId] of Object.values(formation).entries()) {
    const item = boots[index];
    if (item === undefined) throw new Error("Botas de referência ausentes.");
    const equipped = await api().inject({ method: "PUT", url: `/characters/${characterId}/equipment/feet`,
      headers: { ...owner.headers, "idempotency-key": randomUUID() }, payload: { equipmentId: item.id } });
    expect(equipped.statusCode).toBe(204);
  }
  const mage = `/characters/${formation.middle}`;
  const change = (path: string, payload: object) =>
    api().inject({ method: "PUT", url: `${mage}/${path}`, headers: owner.headers, payload });
  expect((await change("skills/fireball", { rank: 1 })).statusCode).toBe(200);
  const build = { actions: [{ skillId: "fireball", condition: { kind: "always" } }], passives: [] };
  const saveBuild = async (mode: "pve" | "pvp") => {
    const detail = characterDetail.parse((await api().inject({ method: "GET", url: mage, headers: owner.headers })).json());
    const current = detail.builds.find((entry) => entry.mode === mode);
    if (current === undefined) throw new Error("Build de referência ausente.");
    return change(`builds/${mode}`, { ...build, revision: current.revision });
  };
  const body = { locationId: "fang-den", formation, reserved: [{ itemId: potion, quantity: "3" }] };
  const key = randomUUID();
  await pool.query(`insert into game.character_resources (character_id, hp, mp)
    select unnest($1::uuid[]), 1, 0 on conflict (character_id) do update set hp = excluded.hp, mp = excluded.mp`, [Object.values(formation)]);
  const [response, repeated] = await Promise.all([startTrio(owner, body, key), startTrio(owner, body, key)]);
  expect([response.statusCode, repeated.statusCode]).toEqual([201, 201]);
  const initial = activityDto.parse(response.json());
  expect(activityDto.parse(repeated.json()).id).toBe(initial.id);
  expect(initial.runnerId).toBe(fangDenEntryRunner.id);
  expect(initial.party?.map(({ characterId, position }) => [position, characterId])).toEqual(Object.entries(formation));
  expect(initial.expiresAt).toBe(new Date(epoch + 43_200_000).toISOString());
  expect((await startTrio(owner, { ...body, formation: { ...formation, front: formation.rear, rear: formation.front } }, key)).statusCode).toBe(409);

  now += 1_001;
  const sceneResponse = await api().inject({ method: "GET", url: `/activities/${initial.id}/scene`, headers: owner.headers });
  expect(sceneResponse.statusCode).toBe(200);
  const scene = liveActivityScene.parse(sceneResponse.json());
  if (scene.phase !== "combat") throw new Error("A primeira onda da dungeon deveria estar em combate.");
  const players = scene.encounter.combatants.filter(({ side }) => side === "player");
  expect(players.map(({ id }) => id)).toEqual(Object.values(formation));
  for (const { hp, maxHp, mp, maxMp } of players) expect({ hp, mp }).toEqual({ hp: maxHp, mp: maxMp });

  now += 88_999;
  const reconcile = () => api().inject({ method: "GET", url: `/activities/${initial.id}`, headers: owner.headers });
  const [first, parallel] = await Promise.all([reconcile(), reconcile()]);
  const result = activityDto.parse(first.json());
  expect(activityDto.parse(parallel.json()).result).toEqual(result.result);
  expect(result.result.victories).toBeGreaterThan(0);
  const readDebrief = () => api().inject({ method: "GET", url: `/activities/${initial.id}/dungeon-debrief`, headers: owner.headers });
  const debriefResponse = await readDebrief();
  expect(debriefResponse.statusCode).toBe(200);
  expect(debriefResponse.json()).toMatchObject({
    totalStages: 4, furthestStage: expect.any(Number), progressComplete: true,
    potions: { reserved: "3", used: result.result.consumed.find(({ itemId }) => itemId === potion)?.quantity ?? "0" },
  });
  const stranger = await newAccount();
  expect((await api().inject({ method: "GET", url: `/activities/${initial.id}/dungeon-debrief`, headers: stranger.headers })).statusCode).toBe(404);
  const replayResponse = await api().inject({ method: "GET", url: `/activities/${initial.id}/replay`, headers: owner.headers });
  const replay = encounterReplay.parse(replayResponse.json());
  expect(replay.combatants).toHaveLength(6);
  expect(replay.combatants.filter(({ side }) => side === "player").map(({ id, position, equipmentAppearance }) => ({
    id, position, equipped: equipmentAppearance?.some(({ slot, definitionId }) => slot === "feet" && definitionId === "training-boots"),
  }))).toEqual(Object.entries(formation).map(([position, id]) => ({ id, position, equipped: true })));

  expect((await saveBuild("pvp")).statusCode).toBe(200);
  expect(activityDto.parse((await reconcile()).json()).finishedAt).toBeNull();
  now += 1;
  expect((await saveBuild("pve")).statusCode).toBe(200);
  const stopped = activityDto.parse((await reconcile()).json());
  expect(stopped).toMatchObject({ endReason: "stopped", stopMs: now - epoch });
  expect(stopped.finishedAt).not.toBeNull();
  expect((await readDebrief()).json()).toMatchObject({
    totalStages: 4,
    potions: { reserved: "3", used: stopped.result.consumed.find(({ itemId }) => itemId === potion)?.quantity ?? "0" },
  });
  expect((await pool.query("select count(*)::int as count from game.activity_participants where activity_id = $1 and released_at is not null",
    [initial.id])).rows).toEqual([{ count: 3 }]);
  // D-290: a dungeon concede ouro e itens, nunca XP.
  expect(stopped.result.experience).toBe("0");
  expect(BigInt(stopped.result.gold)).toBeGreaterThan(0n);
  for (const member of stopped.party ?? []) {
    expect(member.result.experience).toBe("0");
    const startXp = member.characterId === formation.middle ? "10200" : "7000";
    expect((await characterOf(owner, member.characterId)).experience).toBe(startXp);
  }
  expect((await inventoryOf(owner)).gold).toBe(stopped.result.gold);
  expect((await inventoryOf(owner)).stacks.find(({ itemId }) => itemId === potion)?.quantity ?? "0").toBe(
    String(3n * starterPotions.quantity + BigInt(stopped.result.returned.find(({ itemId }) => itemId === potion)?.quantity ?? "0") +
      BigInt(stopped.result.loot.find(({ itemId }) => itemId === potion)?.quantity ?? "0")),
  );

  now += 1;
  const reportResponse = await api().inject({ method: "GET",
    url: `/activities/report?since=${encodeURIComponent(new Date(epoch).toISOString())}`, headers: owner.headers });
  const report = offlineReport.parse(reportResponse.json());
  expect(report.characters.map(({ gold, level }) => [gold, level]).toSorted()).toEqual([["0", 8], ["0", 8], ["0", 9]]);
  expect(report.parties).toEqual([expect.objectContaining({ activityId: initial.id, gold: stopped.result.gold, finished: true })]);

  const renewed = await startTrio(owner, { ...body, reserved: [] });
  expect(renewed.statusCode).toBe(201);
  const second = activityDto.parse(renewed.json());
  expect(second.id).not.toBe(initial.id);
  expect(second.party?.map(({ characterId }) => characterId)).toEqual(Object.values(formation));
  expect((await stored(second.id)).checkpoint).toMatchObject({ members: expect.arrayContaining([
    expect.objectContaining({ character: expect.objectContaining({
      id: formation.middle, skillLoadout: { actions: [{ ...build.actions[0], rank: 1 }], passives: [] },
    }) }),
  ]) });
});

test("dungeon anterior atinge o limite de 12 horas e libera os três para iniciar pela versão atual", async () => {
  const owner = await newAccount();
  const formation = await trioOf(owner);
  const body = { locationId: "fang-den", formation };
  const key = randomUUID();
  const previous = new ActivitiesService(api().get(DatabaseService), { runners: [fangDenNormalRunner], now: () => now });
  const started = await previous.startTrioAtLocation(owner.id, { ...body, operationKey: key });
  expect(started.runnerId).toBe(fangDenNormalRunner.id);
  now += 43_200_001;
  const result = await api().inject({ method: "GET", url: `/activities/${started.id}`, headers: owner.headers });
  const expired = activityDto.parse(result.json());
  expect(expired).toMatchObject({ processedMs: 43_200_000, endReason: "time-limit" });
  const active = await api().inject({ method: "GET", url: "/activities", headers: owner.headers });
  expect(activityList.parse(active.json())).toEqual([]);
  const repeated = activityDto.parse((await startTrio(owner, body, key)).json());
  expect(repeated).toEqual(expired);
  const next = activityDto.parse((await startTrio(owner, body)).json());
  expect(next).toMatchObject({ processedMs: 0, finishedAt: null, runnerId: fangDenEntryRunner.id });
  expect(next.id).not.toBe(expired.id);
}, 25_000);

test("a liquidação concede equipamentos com a raridade sorteada pelo executor", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  await pool.query("update game.characters set level = 6, experience = 1800 where id = $1", [characterId]);
  // Expedição contínua (D-288): sem prazo fixo, por isso o contrato público em vez do esquema local.
  const started = activityDto.parse((await startActivity(owner, { characterId, locationId: rareRunner.locationId })).json());
  now += 120_000;
  const listDrops = async (subject: Owner) => {
    const response = await api().inject({ method: "GET", url: "/activity-drops", headers: subject.headers });
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    return activityDropFeed.parse(response.json());
  };
  // Nem recebimento de arma inicial nem tempo simulado ainda não liquidado aparecem no diário.
  expect(await listDrops(owner)).toEqual([]);
  const stranger = await newAccount();
  const liveUrl = `/activity-drops/${started.id}/settle`;
  expect((await api().inject({ method: "POST", url: liveUrl, headers: stranger.headers })).statusCode).toBe(404);
  const live = await api().inject({ method: "POST", url: liveUrl, headers: owner.headers });
  expect(live.statusCode).toBe(200);
  const liveDrops = activityDropFeed.parse(live.json());
  expect(liveDrops.length).toBeGreaterThan(0);
  const retryLive = await api().inject({ method: "POST", url: liveUrl, headers: owner.headers });
  expect(retryLive.json()).toEqual(liveDrops);
  const settled = await api().inject({ method: "GET", url: `/activities/${started.id}`, headers: owner.headers });
  const result = activityDto.parse(settled.json());
  expect(result.processedMs).toBe(120_000);
  const rings = obtained((await inventoryOf(owner)).equipment);
  expect(rings.length).toBeGreaterThan(0);
  const stored = await pool.query<{ rarity: string }>("select rarity from game.equipment_instances where account_id = $1 and definition_id = 'copper-ring'", [owner.id]);
  expect(stored.rows.length).toBe(rings.length);
  expect(stored.rows.every(({ rarity }) => rarity === "rare")).toBe(true);
  expect(result.result.equipmentDrops).toEqual([{
    definitionId: "copper-ring",
    definitionVersion: rings[0]?.definitionVersion,
    rarity: "rare",
    quantity: rings.length,
    details: expect.objectContaining({ slot: rings[0]?.slot, modifiers: rings[0]?.modifiers }),
  }]);
  const drops = await listDrops(owner);
  expect(drops).toEqual(liveDrops);
  expect(drops.length).toBe(Math.min(rings.length + 1, 30));
  const equipmentDrops = drops.filter((drop) => drop.kind === "equipment");
  expect(equipmentDrops.length).toBeGreaterThan(0);
  for (const drop of equipmentDrops) {
    expect(drop).toMatchObject({ activityId: started.id, locationId: rareRunner.locationId, itemId: "copper-ring", quantity: "1", rarity: "rare" });
    expect(rings.some(({ id }) => id === drop.equipmentId)).toBe(true);
  }
  expect(drops.find(({ kind }) => kind === "stack")).toMatchObject({
    itemId: "wolf-pelt", quantity: result.result.loot.find(({ itemId }) => itemId === "wolf-pelt")?.quantity,
  });
  expect(drops.map(({ id }) => id)).toEqual(drops.map(({ id }) => id).toSorted().reverse());
  expect(await listDrops(stranger)).toEqual([]);
  expect((await api().inject({ method: "GET", url: "/activity-drops" })).statusCode).toBe(401);

  now += 1;
  const response = await api().inject({
    method: "GET", url: `/activities/report?since=${encodeURIComponent(started.startedAt)}`, headers: owner.headers,
  });
  expect(offlineReport.parse(response.json()).characters[0]?.equipmentDrops).toEqual(result.result.equipmentDrops);

  const toSell = equipmentDrops[0];
  if (toSell === undefined) throw new Error("Queda de referência ausente.");
  const catalog = capitalCatalog.parse((await api().inject({ method: "GET", url: "/capital", headers: owner.headers })).json());
  const price = catalog.merchant.equipmentPurchases.find(({ equipmentId }) => equipmentId === toSell.equipmentId)?.priceGold;
  expect(price).toBeDefined();
  const sale = await api().inject({
    method: "POST", url: "/capital/merchant/sales", headers: { ...owner.headers, "idempotency-key": randomUUID() },
    payload: { equipmentIds: [toSell.equipmentId], expectedTotalGold: price },
  });
  expect(sale.statusCode).toBe(200);
  expect(await listDrops(owner)).toEqual(drops);
});

test("a devolução de poções reservadas não se apresenta como queda de PvE", async () => {
  const owner = await newAccount();
  const characterId = await newCharacter(owner);
  await grant(owner.id, { stacks: [{ itemId: potion, quantity: 6n }] });
  const started = activityDto.parse((await startActivity(owner, {
    characterId, locationId: greenFields.id, reserved: [{ itemId: potion, quantity: "4" }],
  })).json());
  const stop = await api().inject({ method: "POST", url: `/activities/${started.id}/stop`, headers: owner.headers });
  expect(stop.statusCode).toBe(200);
  expect(activityDto.parse(stop.json()).result.returned).toEqual([{ itemId: potion, quantity: "4" }]);
  const list = await api().inject({ method: "GET", url: "/activity-drops", headers: owner.headers });
  expect(list.statusCode).toBe(200);
  expect(activityDropFeed.parse(list.json())).toEqual([]);
});
