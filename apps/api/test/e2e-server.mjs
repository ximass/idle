/**
 * Servidor de teste para o fluxo E2E da interface. Usa a API compilada com o PostgreSQL de testes e
 * um relógio com deslocamento controlado por `POST /test/clock`. Nunca é carregado por `src/main.ts`.
 */
import {
  expeditionActivityRules, fangDenGear, greenFields, mvpDungeonRunResetRules, mvpGearContent, mvpGearRules, verticalSliceContent,
  verticalSliceRules,
} from "@medieval-rpg/game-content";
import {
  createPartyRunner, createPveRunner, greenFieldsExpeditionRunner, greenFieldsGearRunner, greenFieldsMvpAlphaRunner, greenFieldsMvpCombatRunner, greenFieldsPartyRunner, greenFieldsRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner, greenFieldsSoloRunner,
} from "../dist/activities/pve-runner.js";
import { createApp } from "../dist/app.js";
import { readApiPort, readDatabaseUrl } from "../dist/config.js";

const port = readApiPort(process.env.API_PORT);
const databaseUrl = readDatabaseUrl(process.env.TEST_DATABASE_URL, "TEST_DATABASE_URL");
let offsetMs = 0;

const guaranteeEquipment = (encounter) => ({
  ...encounter,
  drops: encounter.drops.map((drop) => (drop.kind === "equipment" ? { ...drop, chanceBps: 10_000 } : drop)),
});
const [, boar] = greenFields.encounters;
// Javali de treino garante a recompensa e deixa o personagem vivo para testar o retorno.
const bootsRunner = createPveRunner({
  rules: expeditionActivityRules,
  location: { ...greenFields, id: "test-boots-fields", encounters: [guaranteeEquipment(boar)] },
  combatRules: verticalSliceRules,
  content: {
    ...verticalSliceContent,
    monsters: verticalSliceContent.monsters.map((monster) => monster.id !== "wild-boar" ? monster : {
      ...monster,
      secondaryStats: { ...monster.secondaryStats, physicalAttack: 1, physicalDefense: 0, maxHp: 60 },
    }),
  },
});

// Dungeon de teste: aceita recrutas de nível 1 com monstros enfraquecidos. Registrada por último, atende `fang-den`.
const dungeonMonsters = new Set(["den-wolf", "bristleback-boar", "ancient-tusk"]);
const testDungeonRunner = createPartyRunner({
  rules: { ...mvpDungeonRunResetRules, version: "pve-dungeon-0.1.0-test.5" },
  location: { ...fangDenGear, minimumLevel: 1 },
  combatRules: mvpGearRules,
  content: {
    ...mvpGearContent,
    monsters: mvpGearContent.monsters.map((monster) => !dungeonMonsters.has(monster.id) ? monster : {
      ...monster,
      secondaryStats: { ...monster.secondaryStats, physicalAttack: 1, physicalDefense: 0, maxHp: 40 },
    }),
  },
});

const app = await createApp(databaseUrl, {
  runners: [greenFieldsRunner, greenFieldsExpeditionRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner, greenFieldsMvpCombatRunner, greenFieldsMvpAlphaRunner, greenFieldsPartyRunner, greenFieldsGearRunner, greenFieldsSoloRunner, bootsRunner, testDungeonRunner],
  now: () => Date.now() + offsetMs,
});
const fastify = app.getHttpAdapter().getInstance();
fastify.post("/test/clock", async (request) => {
  const advance = Number(request.body?.advanceMs);
  if (!Number.isSafeInteger(advance) || advance < 0) return { error: "advanceMs inválido" };
  offsetMs += advance;
  return { now: new Date(Date.now() + offsetMs).toISOString() };
});

app.enableShutdownHooks();
await app.listen(port, "127.0.0.1");
