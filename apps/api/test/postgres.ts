import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readDatabaseUrl } from "../src/config.js";

const migrateEntry = fileURLToPath(new URL("../dist/db/migrate.js", import.meta.url));
const execFileAsync = promisify(execFile);

export function testDatabaseUrl(): string {
  return readDatabaseUrl(process.env.TEST_DATABASE_URL, "TEST_DATABASE_URL");
}

export function migrateTestDatabase(databaseUrl: string) {
  return execFileAsync(process.execPath, [migrateEntry], {
    env: { ...process.env, DATABASE_URL: databaseUrl },
    timeout: 5_000,
  });
}
