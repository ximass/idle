import { type DynamicModule, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { DatabaseService } from "../db/database.service.js";
import { MarketController } from "./market.controller.js";
import { MarketService } from "./market.service.js";
import "./market-rules.js";

@Module({})
class MarketModule {}

/** `now` é o relógio do servidor, o mesmo das atividades, e é injetável nos testes para simular a expiração. */
export function connectMarket(now: () => number): DynamicModule {
  return {
    module: MarketModule,
    imports: [AuthModule],
    controllers: [MarketController],
    providers: [{ provide: MarketService, inject: [DatabaseService],
      useFactory: (database: DatabaseService) => new MarketService(database, now) }],
  };
}
