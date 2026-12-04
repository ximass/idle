import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { NpcsController } from "./npcs.controller.js";
import { NpcsService } from "./npcs.service.js";

@Module({
  imports: [AuthModule],
  controllers: [NpcsController],
  providers: [NpcsService],
})
export class NpcsModule {}
