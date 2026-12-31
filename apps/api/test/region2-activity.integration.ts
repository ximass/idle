import { activity as activityDto, encounterReplay, liveActivityScene, locationList } from "@medieval-rpg/contracts";
import { calibratedSoloLocations, fangDenRooms, greenFieldsGear, pacedWorldCatalog, worldExpeditionRules } from "@medieval-rpg/game-content";
import { experienceForLevel } from "@medieval-rpg/game-engine";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { productionRunners } from "../src/activities/production-runners.js";
import { indexRunners } from "../src/activities/activity-runner.js";
import { createApp } from "../src/app.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

/** Executor que inicia as atividades novas da localidade: o último registrado e não aposentado, como na API. */
const startingRunners = indexRunners(productionRunners).locations;
function startingRunner(locationId: string) {
  const runner = startingRunners.get(locationId);
  if (runner === undefined) throw new Error(`Localidade sem executor vigente: ${locationId}`);
  return runner;
}
const eldoriaOutskirtsRunner = startingRunner("eldoria-outskirts");
const whisperingThicketRunner = startingRunner("whispering-thicket");
const mistHollowRunner = startingRunner("mist-hollow");
const hollowOakClearingRunner = startingRunner("hollow-oak-clearing");

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 5);
const minute = 60_000;
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

beforeAll(async () => {
  await migrateTestDatabase(url);
  // Os executores de produção, na mesma ordem do `main.ts`: o relógio é o único elemento injetado.
  app = await createApp(url, { runners: productionRunners, now: () => now });
  await app.init();
}, 15_000);

beforeEach(() => {
  now = epoch;
});

afterAll(async () => {
  try {
    await f.closeMarketListings();
    await app?.close();
  } finally {
    await pool.end();
  }
});

/** Personagem no nível dado, com a experiência da curva da região 2 e os pontos livres em vitalidade. */
async function character(owner: Owner, classId: string, level: number, vitality = 0) {
  const id = await f.newCharacter(owner, classId);
  await pool.query("update game.characters set level = $2, experience = $3, allocated_vitality = $4 where id = $1",
    [id, level, experienceForLevel(level, worldExpeditionRules.experienceCurve), vitality]);
  return id;
}

function start(owner: Owner, characterId: string, locationId: string) {
  return f.post(owner, "/activities", { characterId, locationId, reserved: [] });
}

async function stop(owner: Owner, id: string) {
  const response = await f.post(owner, `/activities/${id}/stop`, {}, null);
  expect(response.statusCode, response.body).toBe(200);
  return activityDto.parse(response.json());
}

test("personagem de nível 10 inicia a expedição do Orla do Bosque, liquida e reproduz o último encontro", async () => {
  const owner = await f.newAccount();
  // Sem equipamento nem habilidades, só o Guerreiro com vitalidade atravessa a região de forma estável (vide world-content.test.ts).
  const characterId = await character(owner, "warrior", 10, 18);
  const started = await start(owner, characterId, "eldoria-outskirts");
  expect(started.statusCode, started.body).toBe(201);
  const created = activityDto.parse(started.json());
  expect(created).toMatchObject({
    kind: "expedition", locationId: "eldoria-outskirts", runnerId: eldoriaOutskirtsRunner.id, characterId,
  });
  expect(created.runnerId).toMatch(/^pve-solo:eldoria-outskirts:/);

  now += 20 * minute;
  const finished = await stop(owner, created.id);
  expect(finished.finishedAt).toBe(new Date(now).toISOString());
  expect(["stopped", "death"]).toContain(finished.endReason);
  expect(finished.result.victories).toBeGreaterThan(0);
  expect(BigInt(finished.result.experience)).toBeGreaterThan(0n);
  expect(BigInt(finished.result.gold)).toBeGreaterThan(0n);
  expect(finished.result.level).toBeGreaterThanOrEqual(10);

  // O ouro e o XP liquidados chegam ao personagem e à conta, e o ledger fecha.
  expect((await f.inventoryOf(owner)).gold).toBe(finished.result.gold);
  const detail = await f.get(owner, `/characters/${characterId}`);
  expect(BigInt((detail.json() as { experience: string }).experience))
    .toBe(experienceForLevel(10, worldExpeditionRules.experienceCurve) + BigInt(finished.result.experience));
  await f.expectLedgerMatchesBalances(owner.id);

  const replayed = await f.get(owner, `/activities/${created.id}/replay`);
  expect(replayed.statusCode, replayed.body).toBe(200);
  const replay = encounterReplay.parse(replayed.json());
  expect(replay.activityId).toBe(created.id);
  expect(["forest-bear", "giant-spider", "veiled-weaver"]).toContain(replay.monsterId);
  expect(replay.events.length).toBeGreaterThan(0);
  // Etapa 3e: o trecho é uma sequência de ondas, com inimigos sorteados da própria localidade.
  expect(replay.waves?.total).toBeGreaterThan(1);
  for (const { monsterId } of replay.combatants.filter(({ side }) => side === "enemy")) {
    expect(["forest-bear", "giant-spider", "veiled-weaver"]).toContain(monsterId);
  }
  expect(replay.combatants.find(({ id }) => id === characterId)).toMatchObject({ side: "player", classId: "warrior", level: expect.any(Number) });
}, 30_000);

test("o nível mínimo de cada localidade do Bosque é aplicado pela API, sem iniciar nem reservar nada", async () => {
  const owner = await f.newAccount();
  const cases = [
    ["eldoria-outskirts", 10, eldoriaOutskirtsRunner], ["whispering-thicket", 14, whisperingThicketRunner],
    ["mist-hollow", 17, mistHollowRunner], ["hollow-oak-clearing", 20, hollowOakClearingRunner],
  ] as const;
  const below = await character(owner, "warrior", 1);
  for (const [locationId, minimum, runner] of cases) {
    expect(runner.minimumLevel).toBe(minimum);
    await pool.query("update game.characters set level = $2, experience = $3 where id = $1",
      [below, minimum - 1, experienceForLevel(minimum - 1, worldExpeditionRules.experienceCurve)]);
    const refused = await start(owner, below, locationId);
    expect(refused.statusCode, `${locationId} abaixo do nível`).toBe(409);
    expect(refused.json()).toMatchObject({ message: "Nível insuficiente para a localidade." });
  }
  const active = await f.get(owner, "/activities");
  expect(active.json()).toEqual([]);
});

test("Clareira do Carvalho Oco exige nível 20; o nível 20 com vitalidade vence o chefe e recebe o fragmento", async () => {
  const owner = await f.newAccount();
  const rookie = await character(owner, "warrior", 19, 36);
  expect((await start(owner, rookie, "hollow-oak-clearing")).statusCode).toBe(409);
  await pool.query("update game.characters set level = 20, experience = $2, allocated_vitality = 38 where id = $1",
    [rookie, experienceForLevel(20, worldExpeditionRules.experienceCurve)]);

  const started = await start(owner, rookie, "hollow-oak-clearing");
  expect(started.statusCode, started.body).toBe(201);
  const created = activityDto.parse(started.json());
  expect(created).toMatchObject({ locationId: "hollow-oak-clearing", runnerId: hollowOakClearingRunner.id });

  // Em plena luta: a cena mostra o chefe e o checkpoint gravado leva o limite de 180 s do encontro até o motor.
  now += worldExpeditionRules.searchMs + 5_000;
  const scene = await f.get(owner, `/activities/${created.id}/scene`);
  expect(scene.statusCode, scene.body).toBe(200);
  const live = liveActivityScene.parse(scene.json());
  expect(live.phase).toBe("combat");
  if (live.phase === "combat") expect(live.encounter.monsterId).toBe("hollow-oak-guardian");
  expect((await f.get(owner, `/activities/${created.id}`)).statusCode).toBe(200);
  const { rows } = await pool.query<{ limit: number | null; monster: string | null }>(
    `select (checkpoint #>> '{phase,combat,initialInput,maxDurationMs}')::int as limit, checkpoint #>> '{phase,monsterId}' as monster
     from game.activities where id = $1`, [created.id]);
  expect(rows[0]).toEqual({ limit: 180_000, monster: "hollow-oak-guardian" });

  now += 12 * minute;
  const finished = await stop(owner, created.id);
  expect(finished.result.victories).toBeGreaterThan(0);
  expect(BigInt(finished.result.experience)).toBe(BigInt(finished.result.victories) * 90n);
  expect(finished.result.loot).toContainEqual({ itemId: "hollow-oak-fragment", quantity: String(finished.result.victories) });
  const inventory = await f.inventoryOf(owner);
  expect(inventory.stacks).toContainEqual(expect.objectContaining({ itemId: "hollow-oak-fragment", quantity: String(finished.result.victories) }));

  const replay = encounterReplay.parse((await f.get(owner, `/activities/${created.id}/replay`)).json());
  expect(replay.monsterId).toBe("hollow-oak-guardian");
  expect(replay.durationMs).toBeLessThanOrEqual(180_000);
  await f.expectLedgerMatchesBalances(owner.id);
}, 60_000);

test("GET /activities/locations lista as quatro localidades do Bosque com encontros, categoria, ouro e drops", async () => {
  const owner = await f.newAccount();
  const response = await f.get(owner, "/activities/locations");
  expect(response.statusCode).toBe(200);
  const locations = locationList.parse(response.json());
  expect(locations.map(({ id }) => id).toSorted()).toEqual(
    ["eldoria-outskirts", "fang-den", "green-fields", "hollow-oak-clearing", "mist-hollow", "whispering-thicket"]);

  const wood = calibratedSoloLocations.filter(({ id }) => id !== greenFieldsGear.id).map((definition) => {
    const published = locations.find(({ id }) => id === definition.id);
    if (published === undefined) throw new Error(`Localidade ausente: ${definition.id}.`);
    return { definition, published };
  });
  expect(wood).toHaveLength(4);
  for (const { definition, published } of wood) {
    expect(published).toMatchObject({ id: definition.id, mode: "solo", minimumLevel: definition.minimumLevel, reservableItems: ["minor-health-potion"] });
    expect(published.dungeon).toBeUndefined();
    expect(published.encounters).toHaveLength(definition.encounters.length);
    const totalWeight = definition.encounters.reduce((sum, { weight }) => sum + weight, 0);
    for (const [index, encounter] of definition.encounters.entries()) {
      const shown = published.encounters[index];
      const category = pacedWorldCatalog.taxonomy.find(({ monsterId }) => monsterId === encounter.monsterId)?.category;
      expect(category).toBeDefined();
      expect(shown).toMatchObject({
        category, experience: encounter.experience, gold: encounter.gold,
        chanceBps: Math.floor((encounter.weight * 10_000) / totalWeight),
      });
      expect(shown?.monsters.map(({ id }) => id)).toEqual([encounter.monsterId]);
      expect(shown?.drops.length).toBe(encounter.drops.length);
      expect(shown?.drops.length).toBeGreaterThan(0);
      expect(shown?.maxDurationMs).toBe(encounter.maxDurationMs);
    }
  }
  const [outskirts, thicket, hollow, clearing] = wood.map(({ published }) => published);
  expect(outskirts?.encounters.map(({ category }) => category)).toEqual(["common", "common", "elite"]);
  expect(thicket?.encounters.map(({ category }) => category)).toEqual(["common", "common", "elite"]);
  expect(hollow?.encounters.map(({ category }) => category)).toEqual(["common", "common", "elite"]);
  expect(clearing?.encounters).toHaveLength(1);
  expect(clearing?.encounters[0]).toMatchObject({ category: "boss", maxDurationMs: 180_000, chanceBps: 10_000 });
  expect(clearing?.encounters[0]?.drops).toContainEqual({ kind: "stack", itemId: "hollow-oak-fragment", chanceBps: 10_000, quantity: 1 });
  expect(clearing?.encounters[0]?.drops.some(({ itemId }) => itemId === "heartwood-amulet")).toBe(true);
  // Só o chefe tem limite próprio entre as expedições do Bosque.
  expect([outskirts, thicket, hollow].flatMap((location) => location?.encounters ?? []).some(({ maxDurationMs }) => maxDurationMs !== undefined)).toBe(false);

  // Campos Verdes e o Covil seguem publicados, agora com a categoria; o Covil publica a duração do chefe de 120 s.
  const fields = locations.find(({ id }) => id === greenFieldsGear.id);
  expect(fields?.encounters.map(({ category }) => category)).toEqual(["common", "common"]);
  const den = locations.find(({ id }) => id === fangDenRooms.id);
  expect(den).toMatchObject({ mode: "trio", dungeon: { stages: 4 } });
  expect(den?.encounters.map(({ category, boss }) => [category, boss])).toEqual(
    [["common", undefined], ["elite", undefined], ["elite", undefined], ["boss", true]]);
  expect(den?.encounters[3]?.maxDurationMs).toBe(120_000);
});
