import {
  attributeAllocationRequest as attributeAllocation, buildMode, createCharacterRequest as newCharacter, entityId as characterId,
  equipmentSlot, equipRequest as equipItem, idempotencyKey, pointResetKind, pointResetRequest, skillId,
  skillLoadoutRequest, skillRankRequest,
} from "@medieval-rpg/contracts";
import { Body, Controller, Delete, Get, Header, Headers, HttpCode, Inject, Param, Post, Put, UseGuards } from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { EquipmentService } from "../economy/equipment.service.js";
import { readInput } from "../read-input.js";
import { CharacterSkillsService } from "./character-skills.service.js";
import { CharactersService } from "./characters.service.js";
import { PointResetsService } from "./point-resets.service.js";

@Controller("characters")
@UseGuards(SessionGuard)
export class CharactersController {
  constructor(
    @Inject(CharactersService) private readonly characters: CharactersService,
    @Inject(EquipmentService) private readonly equipment: EquipmentService,
    @Inject(CharacterSkillsService) private readonly skills: CharacterSkillsService,
    @Inject(PointResetsService) private readonly resets: PointResetsService,
  ) {}

  @Post()
  create(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown) {
    return this.characters.create(account.id, readInput(newCharacter, body));
  }

  @Get()
  @Header("Cache-Control", "no-store")
  list(@CurrentSession() { account }: SessionPrincipal) {
    return this.characters.list(account.id);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  get(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.characters.get(account.id, readInput(characterId, id));
  }

  @Put(":id/attributes")
  allocate(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Body() body: unknown) {
    return this.characters.allocate(account.id, readInput(characterId, id), readInput(attributeAllocation, body));
  }

  @Get(":id/resets/:kind")
  @Header("Cache-Control", "no-store")
  quoteReset(
    @CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Param("kind") kind: unknown,
  ) {
    return this.resets.quote(account.id, readInput(characterId, id), readInput(pointResetKind, kind));
  }

  @Post(":id/resets/:kind")
  @HttpCode(204)
  resetPoints(
    @CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Param("kind") kind: unknown,
    @Body() body: unknown, @Headers("idempotency-key") key: unknown,
  ) {
    return this.resets.reset(account.id, readInput(characterId, id), readInput(pointResetKind, kind),
      readInput(pointResetRequest, body).quote, readInput(idempotencyKey, key));
  }

  @Get(":id/skills")
  @Header("Cache-Control", "no-store")
  getSkills(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.skills.get(account.id, readInput(characterId, id));
  }

  @Put(":id/skills/:skillId")
  learnSkill(
    @CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown,
    @Param("skillId") skill: unknown, @Body() body: unknown,
  ) {
    return this.skills.learn(account.id, readInput(characterId, id), readInput(skillId, skill),
      readInput(skillRankRequest, body).rank);
  }

  @Put(":id/builds/:mode")
  setBuild(
    @CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown,
    @Param("mode") mode: unknown, @Body() body: unknown,
  ) {
    return this.skills.setBuild(account.id, readInput(characterId, id), readInput(buildMode, mode),
      readInput(skillLoadoutRequest, body));
  }

  @Put(":id/equipment/:slot")
  @HttpCode(204)
  equip(
    @CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Param("slot") slot: unknown,
    @Body() body: unknown, @Headers("idempotency-key") key: unknown,
  ) {
    return this.equipment.setSlot(account.id, readInput(characterId, id), readInput(equipmentSlot, slot),
      readInput(equipItem, body).equipmentId, readInput(idempotencyKey, key));
  }

  @Delete(":id/equipment/:slot")
  @HttpCode(204)
  unequip(
    @CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Param("slot") slot: unknown,
    @Headers("idempotency-key") key: unknown,
  ) {
    return this.equipment.setSlot(account.id, readInput(characterId, id), readInput(equipmentSlot, slot),
      null, readInput(idempotencyKey, key));
  }

  @Delete(":id")
  @HttpCode(204)
  delete(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.characters.delete(account.id, readInput(characterId, id));
  }
}
