import { type DynamicModule, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { DatabaseService } from "../db/database.service.js";
import { ArenaController } from "./arena.controller.js";
import { ArenaService } from "./arena.service.js";
import { RankedArenaService } from "./ranked-arena.service.js";

@Module({})
class ArenaModule {}

export function connectArena(now: () => number, rankedEnabled: boolean): DynamicModule {
  return {
    module: ArenaModule,
    imports: [AuthModule],
    controllers: [ArenaController],
    providers: [
      { provide: ArenaService, inject: [DatabaseService], useFactory: (database: DatabaseService) => new ArenaService(database, now) },
      { provide: RankedArenaService, inject: [DatabaseService],
        useFactory: (database: DatabaseService) => new RankedArenaService(database, now, rankedEnabled) },
    ],
  };
}
