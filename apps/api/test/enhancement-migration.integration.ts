import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { activity as activityDto, trainingMatch, trainingReplay } from "@medieval-rpg/contracts";
import {
  currentInventoryContent, enhancementInventoryContent, enhancementRules, experimentalInventoryCatalogs, gearInventoryContent, soloReferenceActivityRules, starterWeapons,
} from "@medieval-rpg/game-content";
import { experienceForLevel } from "@medieval-rpg/game-engine";
import { Pool } from "pg";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { z } from "zod";
import { greenFieldsClassGearRunner } from "../src/activities/pve-runner.js";
import { createApp } from "../src/app.js";
import { trainingIntervalMs } from "../src/arena/arena.service.js";
import { capitalFixture } from "./capital-fixture.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const url = testDatabaseUrl();
const pool = new Pool({ connectionString: url, connectionTimeoutMillis: 2_000 });
const epoch = Date.UTC(2026, 11, 3);
const minuteMs = 60_000;
let now = epoch;
let app: Awaited<ReturnType<typeof createApp>> | undefined;
const f = capitalFixture(() => app, pool);
const { api } = f;

// A migração 0016 leva as armas iniciais ao catálogo `.7`, que já não é o atual.
const target = enhancementInventoryContent.version;
const starterIds = new Set<string>(Object.values(starterWeapons));
const opponent = { kind: "reference", composition: { front: "paladin", middle: "rogue", rear: "archer" }, level: 6 } as const;

beforeAll(async () => {
  await migrateTestDatabase(url);
  app = await createApp(url, { runners: [greenFieldsClassGearRunner], now: () => now });
  await app.init();
}, 10_000);

beforeEach(() => {
  now = epoch;
});

afterAll(async () => {
  try { await app?.close(); } finally { await pool.end(); }
});

async function team(classes: readonly [string, string, string]) {
  const owner = await f.newAccount();
  const ids: string[] = [];
  for (const [index, classId] of classes.entries()) {
    const id = await f.newCharacter(owner, classId, index + 1);
    await pool.query("update game.characters set level = 6, experience = $2 where id = $1", [id, experienceForLevel(6, soloReferenceActivityRules.experienceCurve)]);
    ids.push(id);
  }
  const [front, middle, rear] = ids;
  if (front === undefined || middle === undefined || rear === undefined) throw new Error("Time incompleto.");
  return { owner, front, middle, rear };
}

/** Todo `modifiers` de um checkpoint, em qualquer profundidade: o perfil de combate guardado ao iniciar a atividade. */
function modifiersIn(value: unknown): unknown[] {
  if (Array.isArray(value)) return value.flatMap(modifiersIn);
  if (typeof value !== "object" || value === null) return [];
  return Object.entries(value).flatMap(([key, entry]) => (key === "modifiers" && Array.isArray(entry) ? [entry] : modifiersIn(entry)));
}

async function versionsOf(accountIds: readonly string[]) {
  const { rows } = await pool.query<{ id: string; definition_id: string; definition_version: string }>(
    "select id, definition_id, definition_version from game.equipment_instances where account_id = any($1) order by id", [accountIds]);
  return rows;
}

/**
 * Executa a atualização da migração 0016 restrita às contas deste teste. Os arquivos de integração rodam em paralelo no
 * mesmo banco e outros testes mantêm armas iniciais em versões antigas de propósito (o da migração 0010); o predicado e a
 * atribuição são exatamente os da migração.
 */
async function runMigration(accountIds: readonly string[]) {
  const sql = (await readFile(new URL("../drizzle/0016_starter_weapon_attack.sql", import.meta.url), "utf8")).trim().replace(/;$/, "");
  expect(sql).toContain(`SET "definition_version" = '${target}'`);
  return pool.query(`${sql}\n\tAND "account_id" = ANY($1)`, [accountIds]);
}

test("D-318: a migração leva as seis armas iniciais ao catálogo novo e preserva atividades abertas, aparência e arena", async () => {
  const first = await team(["warrior", "mage", "cleric"]);
  const second = await team(["archer", "rogue", "paladin"]);
  const accounts = [first.owner.id, second.owner.id];
  const characters = [first.front, first.middle, first.rear, second.front, second.middle, second.rear];
  const attackStat = ["physicalAttack", "magicAttack", "physicalAttack", "physicalAttack", "physicalAttack", "physicalAttack"];

  // Estado de antes da migração: armas iniciais em catálogos antigos (sem atributos) e itens que não podem ser tocados.
  await f.grant(first.owner.id, { equipmentGrants: ["training-sword", "iron-axe", "training-boots"] });
  // O Guerreiro, o Mago e o Clérigo vêm de catálogos distintos; as demais armas só existem a partir do catálogo .4 (migração 0010).
  const [oldest, older] = experimentalInventoryCatalogs;
  const legacyVersions = [gearInventoryContent.version, older?.version, oldest?.version, ...Array.from({ length: 3 }, () => gearInventoryContent.version)];
  for (const [index, characterId] of characters.entries()) {
    const updated = await pool.query(
      `update game.equipment_instances set definition_version = $2
       where id = (select equipment_id from game.character_equipment where character_id = $1 and slot = 'main-hand')`,
      [characterId, legacyVersions[index]]);
    expect(updated.rowCount).toBe(1);
  }
  const [spareSword] = await f.freeIds(first.owner, "training-sword");
  const [axe] = await f.freeIds(first.owner, "iron-axe");
  const [boots] = await f.freeIds(first.owner, "training-boots");
  if (spareSword === undefined || axe === undefined || boots === undefined) throw new Error("Equipamentos ausentes.");
  await pool.query("update game.equipment_instances set definition_version = $2 where id = $1", [spareSword, oldest?.version]);
  await pool.query("update game.equipment_instances set definition_version = $2 where id = $1", [axe, "inventory-0.1.0-experimental.6"]);
  await pool.query("update game.equipment_instances set definition_version = $2 where id = $1", [boots, "inventory-0.1.0-experimental.2"]);
  expect((await versionsOf(accounts)).filter(({ definition_id }) => starterIds.has(definition_id)).every(({ definition_version }) => definition_version !== target)).toBe(true);

  const attacksBefore = await Promise.all(characters.map((id, index) => f.statOf(index < 3 ? first.owner : second.owner, id, attackStat[index] ?? "")));
  const revisionsBefore = (await pool.query("select character_id, mode, revision from game.character_builds where character_id = any($1) order by character_id, mode", [characters])).rows;

  // Arena: um treino anterior à migração, com a entrada e a aparência gravadas.
  expect((await api().inject({ method: "PUT", url: "/arena/configuration", headers: first.owner.headers,
    payload: { formation: { front: first.front, middle: first.middle, rear: first.rear }, revision: 0 } })).statusCode).toBe(200);
  const trained = async () => {
    const result = await api().inject({ method: "POST", url: "/arena/training", headers: { ...first.owner.headers, "idempotency-key": randomUUID() }, payload: { opponent } });
    expect(result.statusCode).toBe(201);
    return trainingMatch.parse(result.json());
  };
  const matchBefore = await trained();
  const storedMatch = async (id: string) => (await pool.query("select input::text as input, equipment_appearance::text as appearance, rules_version from game.arena_training_matches where id = $1", [id])).rows[0];
  const snapshotBefore = await storedMatch(matchBefore.id);

  // Expedição aberta antes da migração: o perfil de combate fica no checkpoint desde o início.
  const started = await api().inject({
    method: "POST", url: "/activities", headers: { ...second.owner.headers, "idempotency-key": randomUUID() },
    payload: { characterId: second.front, locationId: greenFieldsClassGearRunner.locationId },
  });
  expect(started.statusCode).toBe(201);
  const activityId = activityDto.parse(started.json()).id;
  const activityRow = async () => (await pool.query(
    "select seed, checkpoint::text as checkpoint, revision from game.activities where id = $1", [activityId])).rows[0];
  const appearance = async () => (await pool.query("select equipment_appearance::text as appearance from game.activity_participants where activity_id = $1", [activityId])).rows[0];
  const openBefore = await activityRow();
  const appearanceBefore = await appearance();
  const modifiersBefore = modifiersIn(JSON.parse(openBefore.checkpoint));
  expect(modifiersBefore).toEqual([[]]);

  const others = (await versionsOf(accounts)).filter(({ id }) => id === axe || id === boots);
  const outcome = await runMigration(accounts);
  // As sete armas iniciais (seis equipadas e uma sobressalente) migram; nada mais muda.
  expect(outcome.rowCount).toBe(7);
  const after = await versionsOf(accounts);
  for (const row of after) {
    expect(row.definition_version === target).toBe(starterIds.has(row.definition_id));
  }
  expect(after.filter(({ id }) => id === axe || id === boots)).toEqual(others);
  expect(after.find(({ id }) => id === spareSword)?.definition_version).toBe(target);

  // Idempotente: reexecutar não altera mais nada nas contas deste teste.
  expect((await runMigration(accounts)).rowCount).toBe(0);
  expect(await versionsOf(accounts)).toEqual(after);

  // O perfil de combate publicado passa a incluir o ataque base de cada arma inicial (D-314); as builds não mudam.
  const attacksAfter = await Promise.all(characters.map((id, index) => f.statOf(index < 3 ? first.owner : second.owner, id, attackStat[index] ?? "")));
  expect(attacksAfter).toEqual(attacksBefore.map((value) => (value ?? 0) + 3));
  expect((await pool.query("select character_id, mode, revision from game.character_builds where character_id = any($1) order by character_id, mode", [characters])).rows).toEqual(revisionsBefore);

  // A atividade aberta nada percebe: checkpoint, semente e aparência intactos, e a liquidação segue sem falha técnica.
  expect(await activityRow()).toEqual(openBefore);
  expect(await appearance()).toEqual(appearanceBefore);
  now += 10 * minuteMs;
  const reconciled = await f.get(second.owner, `/activities/${activityId}`);
  expect(reconciled.statusCode).toBe(200);
  expect(activityDto.parse(reconciled.json()).processedMs).toBe(10 * minuteMs);
  const settled = await activityRow();
  expect(settled.seed).toBe(openBefore.seed);
  expect(modifiersIn(JSON.parse(settled.checkpoint))).toEqual(modifiersBefore);
  const stopped = await api().inject({ method: "POST", url: `/activities/${activityId}/stop`, headers: second.owner.headers });
  expect(stopped.statusCode).toBe(200);
  expect(activityDto.parse(stopped.json()).finishedAt).not.toBeNull();
  expect(modifiersIn(JSON.parse((await activityRow()).checkpoint))).toEqual(modifiersBefore);

  // A atividade seguinte já parte do perfil novo.
  const next = await api().inject({
    method: "POST", url: "/activities", headers: { ...second.owner.headers, "idempotency-key": randomUUID() },
    payload: { characterId: second.front, locationId: greenFieldsClassGearRunner.locationId },
  });
  expect(next.statusCode).toBe(201);
  const nextCheckpoint = (await pool.query("select checkpoint from game.activities where id = $1", [activityDto.parse(next.json()).id])).rows[0]?.checkpoint;
  expect(modifiersIn(nextCheckpoint)).toEqual([[{ kind: "flat", stat: "physicalAttack", amount: 3 }]]);

  // Arena: o treino antigo é um snapshot imutável e continua reproduzível; o novo usa o perfil atual.
  expect(await storedMatch(matchBefore.id)).toEqual(snapshotBefore);
  const replay = await f.get(first.owner, `/arena/training/${matchBefore.id}/replay`);
  expect(replay.statusCode).toBe(200);
  expect(trainingReplay.parse(replay.json())).toMatchObject({ id: matchBefore.id, outcome: matchBefore.outcome, durationMs: matchBefore.durationMs });
  now += trainingIntervalMs;
  const matchAfter = await trained();
  const attackers = z.object({ attackers: z.array(z.object({ id: z.string(), secondaryStats: z.record(z.string(), z.int()) })) });
  const attackOf = (input: string) => attackers.parse(JSON.parse(input)).attackers.find(({ id }) => id === first.front)?.secondaryStats.physicalAttack;
  expect(attackOf((await storedMatch(matchAfter.id)).input)).toBe((attackOf(snapshotBefore.input) ?? 0) + 3);
}, 60_000);

test("as instâncias de armas iniciais criadas depois da migração já nascem no catálogo novo", async () => {
  const { owner, front } = await team(["warrior", "mage", "cleric"]);
  const weapon = (await f.inventoryOf(owner)).equipment.find(({ equipped }) => equipped?.characterId === front);
  expect(weapon).toMatchObject({ definitionId: starterWeapons.warrior, definitionVersion: currentInventoryContent.version, enhancementLevel: 0 });
  expect(weapon?.modifiers).toEqual([{ kind: "flat", stat: "physicalAttack", amount: 3 }]);
});

test("B6: a migração 0017 dá a versão atual das regras às instâncias já aprimoradas antes de impor a restrição de coerência", async () => {
  const file = await readFile(new URL("../drizzle/0017_enhancement_rules_version.sql", import.meta.url), "utf8");
  const statements = file.split("--> statement-breakpoint").map((statement) => statement.split("\n").filter((line) => !line.startsWith("--")).join("\n").trim());
  expect(statements).toHaveLength(3);
  const [addColumn, backfill, addCheck] = statements;
  expect(addColumn).toMatch(/^ALTER TABLE "game"\."equipment_instances" ADD COLUMN "enhancement_rules_version" text;$/);
  expect(addCheck).toMatch(/ADD CONSTRAINT "equipment_instances_enhancement_rules_version" CHECK/);
  expect(backfill).toBe(`UPDATE "game"."equipment_instances" SET "enhancement_rules_version" = '${enhancementRules.version}' WHERE "enhancement_level" > 0;`);

  // O preenchimento roda numa tabela temporária com o estado de antes da migração, sem tocar nas instâncias do banco.
  const client = await pool.connect();
  try {
    await client.query("create temp table legacy_instances (id int, enhancement_level int not null, enhancement_rules_version text)");
    await client.query("insert into legacy_instances (id, enhancement_level) values (1, 0), (2, 1), (3, 5), (4, 10)");
    await client.query((backfill ?? "").replace('"game"."equipment_instances"', "legacy_instances"));
    const { rows } = await client.query<{ id: number; enhancement_rules_version: string | null }>(
      "select id, enhancement_rules_version from legacy_instances order by id");
    expect(rows).toEqual([
      { id: 1, enhancement_rules_version: null }, { id: 2, enhancement_rules_version: enhancementRules.version },
      { id: 3, enhancement_rules_version: enhancementRules.version }, { id: 4, enhancement_rules_version: enhancementRules.version },
    ]);
    const incoherent = await client.query(`select 1 from legacy_instances where not (enhancement_level = 0 and enhancement_rules_version is null
      or enhancement_level > 0 and enhancement_rules_version is not null)`);
    expect(incoherent.rows).toEqual([]);
  } finally {
    client.release();
  }
  // No banco real a restrição vale: nenhuma instância fica aprimorada sem versão.
  const real = await pool.query("select 1 from game.equipment_instances where (enhancement_level = 0) <> (enhancement_rules_version is null)");
  expect(real.rows).toEqual([]);
});
