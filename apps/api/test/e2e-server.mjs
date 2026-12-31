/**
 * Servidor de teste para o fluxo E2E da interface. Usa a API compilada com o PostgreSQL de testes e
 * um relógio com deslocamento controlado por `POST /test/clock`. Nunca é carregado por `src/main.ts`.
 */
import {
  calibratedDungeonRules, classGearContent, classGearRules, continuousExpeditionRules, expeditionActivityRules,
  fangDenRooms, greenFields, greenFieldsGear, pacedContent, pacedWaveCombatRules, verticalSliceContent, verticalSliceRules,
} from "@medieval-rpg/game-content";
import {
  continuousExpeditionRunners, createPartyRunner, createPveRunner, eldoriaOutskirtsRunner, greenFieldsExpeditionRunner, greenFieldsGearRunner, greenFieldsMvpAlphaRunner, greenFieldsMvpCombatRunner, greenFieldsPartyRunner, greenFieldsRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner, greenFieldsSoloRunner,
  greenFieldsClassGearRunner, greenFieldsWaveRunner, hollowOakClearingRunner, mistHollowRunner, whisperingThicketRunner,
  pacedExpeditionRunners, pacedHollowOakClearingRunner,
} from "../dist/activities/pve-runner.js";
import {
  classGearCraftingRunner, classGearGatheringRunner, craftingRunner, gatheringRunner, npcCraftingRunner, npcGatheringRunner,
  regionTwoCraftingRunner, regionTwoGatheringRunner,
} from "../dist/activities/profession-runner.js";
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

// Encontro curto e seguro para testar a edição da build durante uma expedição ativa.
const [skillEncounter] = greenFieldsGear.encounters;
const skillEnemy = classGearContent.monsters.find(({ id }) => id === skillEncounter.monsterId);
const skillsRunner = createPveRunner({
  rules: continuousExpeditionRules,
  location: { ...greenFieldsGear, id: "test-skills-fields", encounters: [skillEncounter] },
  combatRules: { ...classGearRules, hit: { baseChanceBps: 10_000, minChanceBps: 10_000, maxChanceBps: 10_000 } },
  content: {
    ...classGearContent,
    monsters: classGearContent.monsters.map((monster) => monster !== skillEnemy ? monster : {
      ...monster, secondaryStats: { ...monster.secondaryStats, maxHp: 1 },
    }),
    weapons: classGearContent.weapons.map((weapon) => weapon.id !== skillEnemy.build.weaponId ? weapon : {
      ...weapon, baseAttackIntervalMs: 10_000,
    }),
  },
});

// Dungeon de teste: aceita recrutas de nível 1 com monstros enfraquecidos. Registrada por último, atende `fang-den`.
const dungeonMonsters = new Set(["den-wolf", "bristleback-boar", "ancient-tusk"]);
const testDungeonRunner = createPartyRunner({
  rules: { ...calibratedDungeonRules, version: "pve-dungeon-0.1.0-test.8" },
  location: { ...fangDenRooms, minimumLevel: 1 },
  combatRules: pacedWaveCombatRules,
  content: {
    ...pacedContent,
    monsters: pacedContent.monsters.map((monster) => !dungeonMonsters.has(monster.id) ? monster : {
      ...monster,
      secondaryStats: { ...monster.secondaryStats, physicalAttack: 1, physicalDefense: 0, maxHp: 40 },
    }),
  },
});

const app = await createApp(databaseUrl, {
  runners: [greenFieldsRunner, greenFieldsExpeditionRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner, greenFieldsMvpCombatRunner, greenFieldsMvpAlphaRunner, greenFieldsPartyRunner, greenFieldsGearRunner, greenFieldsSoloRunner, greenFieldsClassGearRunner, bootsRunner, skillsRunner, testDungeonRunner, gatheringRunner, craftingRunner, classGearGatheringRunner, classGearCraftingRunner, npcGatheringRunner, npcCraftingRunner, regionTwoGatheringRunner, regionTwoCraftingRunner, eldoriaOutskirtsRunner, whisperingThicketRunner, mistHollowRunner, hollowOakClearingRunner, ...continuousExpeditionRunners, greenFieldsWaveRunner, ...pacedExpeditionRunners, pacedHollowOakClearingRunner],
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
