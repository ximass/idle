import { Logger, type OnApplicationShutdown } from "@nestjs/common";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export type DatabaseTransaction = Parameters<Parameters<ReturnType<typeof drizzle>["transaction"]>[0]>[0];

export class DatabaseService implements OnApplicationShutdown {
  private readonly pool: Pool;
  readonly db: ReturnType<typeof drizzle>;

  constructor(databaseUrl: string) {
    this.pool = new Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 2_000,
      query_timeout: 3_000,
      statement_timeout: 2_000,
    });
    this.pool.on("error", () => {
      Logger.warn("Conexão ociosa com PostgreSQL interrompida.", DatabaseService.name);
    });
    this.db = drizzle(this.pool);
  }

  async ping(): Promise<void> {
    await this.db.execute(sql`select 1`);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
