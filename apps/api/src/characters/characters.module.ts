import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { EconomyModule } from "../economy/economy.module.js";
import { CharacterSkillsService } from "./character-skills.service.js";
import { CharactersController } from "./characters.controller.js";
import { CharactersService } from "./characters.service.js";

@Module({
  imports: [AuthModule, EconomyModule],
  controllers: [CharactersController],
  providers: [CharactersService, CharacterSkillsService],
})
export class CharactersModule {}
