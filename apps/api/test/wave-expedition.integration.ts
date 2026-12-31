import { activity as activityDto, activityDropFeed, encounterReplay, liveActivityScene, offlineReport, questList } from "@medieval-rpg/contracts";
import { calibratedWaveExpeditionRules } from "@medieval-rpg/game-content";
import { Pool } from "pg";
import { afterAll, beforeAll, expect, test } from "vitest";
import { z } from "zod";
import { advanceRunner } from "../src/activities/activity-runner.js";
import { productionRunners } from "../src/activities/production-runners.js";
import { pacedExpeditionRunners } from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

// D-346: expedição em ondas pela API, com muitas liquidações no meio dos trechos.

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 6);
const potion = calibratedWaveExpeditionRules.normal.potion.itemId;
const found = pacedExpeditionRunners.find(({ locationId, pace }) => locationId === "green-fields" && pace === "normal");
if (found === undefined) throw new Error("Executor normal de Campos Verdes ausente.");
const waveRunner = found;
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
type Owner = Awaited<ReturnType<typeof f.newAccount>>;

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: productionRunners, now: () => now });
  await app.init();
}, 15_000);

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

/** A liquidação que o trilho de drops do jogo aciona enquanto a cena está aberta. */
async function settle(owner: Owner, id: string) {
  const response = await f.post(owner, `/activity-drops/${id}/settle`, {}, null);
  expect(response.statusCode, response.body).toBe(200);
  return activityDropFeed.parse(response.json());
}

const row = z.object({ checkpoint: z.unknown(), seed: z.string() });
const storedActivity = async (id: string) =>
  row.parse((await pool.query("select checkpoint, seed from game.activities where id = $1", [id])).rows[0]);

test("inicia, liquida no meio dos trechos, para, reproduz e paga cada abate uma única vez", async () => {
  const owner = await f.newAccount();
  const characterId = await f.newCharacter(owner, "warrior");
  await f.grant(owner.id, { stacks: [{ itemId: potion, quantity: 10n }] });
  expect((await f.post(owner, "/quests/recruit-first-hero/claim", {})).statusCode).toBeLessThan(300);
  const goldBefore = await f.goldOf(owner);
  const potionsBefore = await f.stackOf(owner, potion);

  const started = await f.post(owner, "/activities", {
    characterId, locationId: "green-fields", reserved: [{ itemId: potion, quantity: "10" }], potionThresholdPercent: 50,
  });
  expect(started.statusCode, started.body).toBe(201);
  const created = activityDto.parse(started.json());
  expect(created.runnerId).toBe(waveRunner.id);
  const initial = await storedActivity(created.id);

  // Consulta a cada 2 s, como a cena ao vivo, até ver o fim do primeiro trecho.
  let finished = false;
  let midTrechoKills = 0;
  for (let poll = 0; !finished; poll += 1) {
    expect(poll, "o primeiro trecho não terminou").toBeLessThan(400);
    now += 2_000;
    await settle(owner, created.id);
    const live = await read(owner, liveActivityScene, `/activities/${created.id}/scene?watchingEncounter=0`);
    if (live.phase !== "combat") continue;
    const { encounter } = live;
    expect(encounter.waves?.total).toBe(4);
    expect(encounter.combatants.filter(({ side }) => side === "enemy").map(({ id }) => id))
      .toEqual(encounter.waves?.presence.map(({ combatantId }) => combatantId));
    finished = encounter.completed === true;
    if (!finished) {
      expect(encounter.encounterIndex).toBe(0);
      midTrechoKills = encounter.events.filter((event) => event.kind === "knockout" && event.combatantId !== characterId).length;
    }
  }
  expect(midTrechoKills).toBeGreaterThan(0);

  // Segue até o meio de um trecho posterior, com um abate já pago antes da parada.
  const phaseSchema = z.object({ phase: z.object({ kind: z.string(), rewardedKills: z.int().optional() }) });
  for (let poll = 0; ; poll += 1) {
    expect(poll, "nenhum abate no segundo trecho").toBeLessThan(400);
    now += 700;
    await settle(owner, created.id);
    const { phase } = phaseSchema.parse((await storedActivity(created.id)).checkpoint);
    if (phase.kind === "fighting" && (phase.rewardedKills ?? 0) > 0) break;
  }

  const stopped = await f.post(owner, `/activities/${created.id}/stop`, {}, null);
  expect(stopped.statusCode, stopped.body).toBe(200);
  const done = activityDto.parse(stopped.json());
  expect(done).toMatchObject({ endReason: "stopped", stopMs: now - epoch });
  expect(done.result.interrupted).toBe(1);

  // Gabarito: a mesma expedição em uma liquidação só, a partir do checkpoint inicial gravado.
  const oracle = advanceRunner(waveRunner, {
    checkpoint: initial.checkpoint, seed: initial.seed, fromMs: 0, toMs: now - epoch, closing: true,
    reserved: [{ itemId: potion, quantity: 10n }],
  });
  if (!("experience" in oracle) || "members" in oracle || "profession" in oracle) throw new Error("Esperado lote solo.");
  const consumed = oracle.consumed.reduce((sum, { quantity }) => sum + quantity, 0n);
  expect(done.result).toMatchObject({
    victories: oracle.totals?.victories, defeats: 0, experience: oracle.experience.toString(), gold: oracle.gold.toString(),
    loot: oracle.loot.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() }))
      .toSorted((a, b) => (a.itemId < b.itemId ? -1 : 1)),
    equipmentGrants: oracle.equipmentGrants.toSorted(),
  });

  // O que foi pago chegou uma única vez ao personagem, à carteira e ao estoque.
  const character = await read(owner, z.object({ experience: z.string() }), `/characters/${characterId}`);
  expect(character.experience).toBe(done.result.experience);
  expect(await f.goldOf(owner)).toBe(goldBefore + oracle.gold);
  const potionLoot = oracle.loot.find(({ itemId }) => itemId === potion)?.quantity ?? 0n;
  expect(await f.stackOf(owner, potion)).toBe(potionsBefore - consumed + potionLoot);
  await f.expectLedgerMatchesBalances(owner.id);

  // Liquidar de novo depois do fim não paga nada.
  await settle(owner, created.id);
  expect((await read(owner, activityDto, `/activities/${created.id}`)).result).toEqual(done.result);
  expect(await f.goldOf(owner)).toBe(goldBefore + oracle.gold);

  now += 1; // o relatório cobre o intervalo semiaberto até agora
  const report = await read(owner, offlineReport, `/activities/report?since=${new Date(epoch).toISOString()}`);
  expect(report.characters).toMatchObject([{ characterId, victories: done.result.victories, gold: done.result.gold }]);

  // "Vitórias" conta monstros derrotados, inclusive os dos trechos interrompidos.
  const { quests } = await read(owner, questList, "/quests");
  expect(quests.find(({ id }) => id === "first-expedition")).toMatchObject({ state: "claimable" });

  const replay = await read(owner, encounterReplay, `/activities/${created.id}/replay`);
  expect(replay.outcome).toBe("victory");
  expect(replay.waves?.total).toBe(4);
  expect(replay.waves?.presence.length).toBeGreaterThanOrEqual(4);
  expect(replay.combatants.filter(({ side }) => side === "enemy").map(({ id }) => id))
    .toEqual(replay.waves?.presence.map(({ combatantId }) => combatantId));
}, 60_000);
