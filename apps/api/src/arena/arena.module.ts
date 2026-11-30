import { type DynamicModule, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { DatabaseService } from "../db/database.service.js";
import { ArenaController } from "./arena.controller.js";
import { ArenaService } from "./arena.service.js";

@Module({})
class ArenaModule {}

export function connectArena(now: () => number): DynamicModule {
  return {
    module: ArenaModule,
    imports: [AuthModule],
    controllers: [ArenaController],
    providers: [{ provide: ArenaService, inject: [DatabaseService],
      useFactory: (database: DatabaseService) => new ArenaService(database, now) }],
  };
}
