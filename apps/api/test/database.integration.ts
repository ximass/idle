import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createApp } from "../src/app.js";
import { readDatabaseUrl } from "../src/config.js";

const migrateEntry = fileURLToPath(new URL("../dist/db/migrate.js", import.meta.url));
const migrationsFolder = fileURLToPath(new URL("../drizzle/", import.meta.url));
const execFileAsync = promisify(execFile);

test("serializa migrations concorrentes, reaplica sem duplicar e verifica a saúde no PostgreSQL", async () => {
  const databaseUrl = readDatabaseUrl(process.env.TEST_DATABASE_URL, "TEST_DATABASE_URL");
  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2_000 });
  const app = await createApp(databaseUrl);
  try {
    const runMigrations = () => execFileAsync(process.execPath, [migrateEntry], {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      timeout: 5_000,
    });

    await Promise.all([runMigrations(), runMigrations()]);
    const readJournal = () => pool.query<{ id: number; hash: string }>(
      "select id, hash from drizzle.__drizzle_migrations order by id",
    );
    const first = await readJournal();
    expect(first.rows.map((row) => row.hash)).toEqual(
      readMigrationFiles({ migrationsFolder }).map((migration) => migration.hash),
    );

    await runMigrations();
    expect((await readJournal()).rows).toEqual(first.rows);
    expect((await pool.query("select to_regnamespace('game')::text as schema, uuid_extract_version(uuidv7()) as version")).rows)
      .toEqual([{ schema: "game", version: 7 }]);

    await app.init();
    const response = await app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  } finally {
    await app.close();
    await pool.end();
  }
}, 15_000);
