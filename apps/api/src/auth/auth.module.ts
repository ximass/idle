import { type DynamicModule, Module } from "@nestjs/common";
import { ThrottlerModule } from "@nestjs/throttler";
import { DatabaseService } from "../db/database.service.js";
import { AuthController } from "./auth.controller.js";
import { AuthService } from "./auth.service.js";
import { PresenceService } from "./presence.service.js";

@Module({
  imports: [ThrottlerModule.forRoot([{ ttl: 60_000, limit: 10 }])],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}

@Module({})
class PresenceModule {}

export function connectPresence(now: () => number): DynamicModule {
  return {
    module: PresenceModule,
    global: true,
    providers: [{ provide: PresenceService, inject: [DatabaseService],
      useFactory: (database: DatabaseService) => new PresenceService(database, now) }],
    exports: [PresenceService],
  };
}
