import { parseArgs } from "node:util";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import { readDatabaseUrl } from "../config.js";
import { readEconomyReport, serializeEconomyReport } from "./economy-report.js";

/**
 * Relatório econômico do banco (M4.07.b): `pnpm --filter @medieval-rpg/api economy:report [--account <uuid>]...`.
 * Só lê. Sai com código 2 se alguma conferência falhar, para uso em scripts.
 */
const { values } = parseArgs({ options: { account: { type: "string", multiple: true } } });
const accountIds = z.array(z.uuid()).optional().parse(values.account);
const pool = new Pool({ connectionString: readDatabaseUrl(process.env.DATABASE_URL), connectionTimeoutMillis: 2_000 });

try {
  const report = await readEconomyReport(drizzle(pool), accountIds === undefined ? {} : { accountIds });
  process.stdout.write(`${JSON.stringify(serializeEconomyReport(report), null, 2)}\n`);
  const failed = report.checks.filter(({ ok }) => !ok);
  if (failed.length > 0) {
    process.stderr.write(`Conferências com divergência: ${failed.map(({ id }) => id).join(", ")}\n`);
    process.exitCode = 2;
  }
} finally {
  await pool.end();
}
