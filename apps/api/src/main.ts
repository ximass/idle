import { greenFieldsExpeditionRunner, greenFieldsRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner } from "./activities/pve-runner.js";
import { createApp } from "./app.js";
import { readApiPort, readDatabaseUrl } from "./config.js";

const port = readApiPort(process.env.API_PORT);
const app = await createApp(readDatabaseUrl(process.env.DATABASE_URL), {
  runners: [greenFieldsRunner, greenFieldsExpeditionRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner],
});

try {
  app.enableShutdownHooks();
  await app.listen(port, "127.0.0.1");
} catch (error) {
  await app.close();
  throw error;
}
