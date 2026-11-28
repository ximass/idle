import { type DynamicModule, Module } from "@nestjs/common";
import { APP_FILTER } from "@nestjs/core";
import { DatabaseExceptionFilter } from "./database-exception.filter.js";
import { DatabaseService } from "./database.service.js";

@Module({
  providers: [{ provide: APP_FILTER, useClass: DatabaseExceptionFilter }],
})
class DatabaseModule {}

export function connectDatabase(databaseUrl: string): DynamicModule {
  return {
    module: DatabaseModule,
    global: true,
    providers: [{ provide: DatabaseService, useFactory: () => new DatabaseService(databaseUrl) }],
    exports: [DatabaseService],
  };
}
