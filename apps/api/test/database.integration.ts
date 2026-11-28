import { fileURLToPath } from "node:url";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { Pool } from "pg";
import { expect, test } from "vitest";
import { createApp } from "../src/app.js";
import { migrateTestDatabase, testDatabaseUrl } from "./postgres.js";

const migrationsFolder = fileURLToPath(new URL("../drizzle/", import.meta.url));

test("serializa migrations concorrentes, reaplica sem duplicar e verifica a saúde no PostgreSQL", async () => {
  const databaseUrl = testDatabaseUrl();
  const pool = new Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2_000 });
  const app = await createApp(databaseUrl);
  try {
    await Promise.all([migrateTestDatabase(databaseUrl), migrateTestDatabase(databaseUrl)]);
    const readJournal = () => pool.query<{ id: number; hash: string }>(
      "select id, hash from drizzle.__drizzle_migrations order by id",
    );
    const first = await readJournal();
    expect(first.rows.map((row) => row.hash)).toEqual(
      readMigrationFiles({ migrationsFolder }).map((migration) => migration.hash),
    );

    await migrateTestDatabase(databaseUrl);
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
