import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { ProfessionsController } from "./professions.controller.js";
import { ProfessionsService } from "./professions.service.js";

@Module({
  imports: [AuthModule],
  controllers: [ProfessionsController],
  providers: [ProfessionsService],
})
export class ProfessionsModule {}
