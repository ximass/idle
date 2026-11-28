import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { readDatabaseUrl } from "../config.js";

const databaseUrl = readDatabaseUrl(process.env.DATABASE_URL);
const client = new Client({ connectionString: databaseUrl, connectionTimeoutMillis: 2_000 });

try {
  await client.connect();
  // Keep the lock and the migrator on the same connection until it closes.
  await client.query("select pg_advisory_lock(hashtextextended('medieval-rpg:drizzle', 0))");
  await migrate(drizzle(client), {
    migrationsFolder: fileURLToPath(new URL("../../drizzle/", import.meta.url)),
  });
  console.log("Migrations aplicadas.");
} finally {
  await client.end();
}
