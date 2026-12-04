import {
  fangDenClassGearRunner, fangDenEntryRunner, fangDenGearRunner, fangDenNormalRunner, fangDenRecoveryRunner, fangDenRunResetRunner, fangDenRunner, greenFieldsClassGearRunner, greenFieldsExpeditionRunner, greenFieldsGearRunner,
  greenFieldsMvpAlphaRunner, greenFieldsMvpCombatRunner, greenFieldsPartyRunner, greenFieldsRunner,
  greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner, greenFieldsSoloRunner,
} from "./activities/pve-runner.js";
import {
  classGearCraftingRunner, classGearGatheringRunner, craftingRunner, gatheringRunner, npcCraftingRunner, npcGatheringRunner,
} from "./activities/profession-runner.js";
import { createApp } from "./app.js";
import { readApiPort, readDatabaseUrl } from "./config.js";

const port = readApiPort(process.env.API_PORT);
const app = await createApp(readDatabaseUrl(process.env.DATABASE_URL), {
  runners: [
    greenFieldsRunner, greenFieldsExpeditionRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner,
    greenFieldsMvpCombatRunner, greenFieldsMvpAlphaRunner, greenFieldsPartyRunner, fangDenRunner, greenFieldsGearRunner,
    fangDenGearRunner, greenFieldsSoloRunner, fangDenNormalRunner, fangDenRecoveryRunner, fangDenRunResetRunner, fangDenEntryRunner,
    // M4.06: equipamentos de classe; o último executor de cada localidade inicia as novas atividades.
    greenFieldsClassGearRunner, fangDenClassGearRunner,
    // Coleta e fabricação: o último executor de cada tipo inicia as novas atividades.
    gatheringRunner, craftingRunner, classGearGatheringRunner, classGearCraftingRunner,
    // M4.02: receitas de NPC; as versões anteriores seguem registradas só para liquidar e reproduzir.
    npcGatheringRunner, npcCraftingRunner,
  ],
}, { rankedArenaEnabled: process.env.RANKED_ARENA_ENABLED === "true" });

try {
  app.enableShutdownHooks();
  await app.listen(port, "127.0.0.1");
} catch (error) {
  await app.close();
  throw error;
}
