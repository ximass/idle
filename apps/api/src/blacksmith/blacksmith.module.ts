import { type DynamicModule, Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { BlacksmithController } from "./blacksmith.controller.js";
import { ENHANCEMENT_ROLL, type EnhancementRoll, serverEnhancementRoll } from "./enhancement-roll.js";
import { EnhancementService } from "./enhancement.service.js";
import { RecyclingService } from "./recycling.service.js";

@Module({})
class BlacksmithModule {}

/** `roll` só existe para testes de integração: nenhuma rota ou configuração pública o expõe. */
export function connectBlacksmith(roll: EnhancementRoll = serverEnhancementRoll): DynamicModule {
  return {
    module: BlacksmithModule,
    imports: [AuthModule],
    controllers: [BlacksmithController],
    providers: [{ provide: ENHANCEMENT_ROLL, useValue: roll }, EnhancementService, RecyclingService],
  };
}
