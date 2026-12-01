import {
  fangDenEntryRunner, fangDenGearRunner, fangDenNormalRunner, fangDenRecoveryRunner, fangDenRunResetRunner, fangDenRunner, greenFieldsExpeditionRunner, greenFieldsGearRunner,
  greenFieldsMvpAlphaRunner, greenFieldsMvpCombatRunner, greenFieldsPartyRunner, greenFieldsRunner,
  greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner, greenFieldsSoloRunner,
} from "./activities/pve-runner.js";
import { createApp } from "./app.js";
import { readApiPort, readDatabaseUrl } from "./config.js";

const port = readApiPort(process.env.API_PORT);
const app = await createApp(readDatabaseUrl(process.env.DATABASE_URL), {
  runners: [
    greenFieldsRunner, greenFieldsExpeditionRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner,
    greenFieldsMvpCombatRunner, greenFieldsMvpAlphaRunner, greenFieldsPartyRunner, fangDenRunner, greenFieldsGearRunner,
    fangDenGearRunner, greenFieldsSoloRunner, fangDenNormalRunner, fangDenRecoveryRunner, fangDenRunResetRunner, fangDenEntryRunner,
  ],
}, { rankedArenaEnabled: process.env.RANKED_ARENA_ENABLED === "true" });

try {
  app.enableShutdownHooks();
  await app.listen(port, "127.0.0.1");
} catch (error) {
  await app.close();
  throw error;
}
