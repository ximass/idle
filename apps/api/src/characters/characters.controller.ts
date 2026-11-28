import { classIds, equipmentSlots } from "@medieval-rpg/game-types";
import { Body, Controller, Delete, Get, Header, Headers, HttpCode, Inject, Param, Post, Put, UseGuards } from "@nestjs/common";
import { z } from "zod";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { EquipmentService } from "../economy/equipment.service.js";
import { readInput } from "../read-input.js";
import { CharactersService } from "./characters.service.js";

const characterId = z.uuidv7().transform((value) => value.toLowerCase());
const newCharacter = z.strictObject({
  name: z.string().trim().min(1).max(32).refine((value) => value.isWellFormed() && !/[\p{Cc}]/u.test(value)),
  classId: z.enum(classIds),
  slot: z.int().min(1).max(3),
});
const points = z.int().nonnegative();
const attributeAllocation = z.strictObject({
  strength: points, intelligence: points, vitality: points, agility: points, spirit: points,
});
const equipmentSlot = z.enum(equipmentSlots);
const equipItem = z.strictObject({ equipmentId: z.uuidv7().transform((value) => value.toLowerCase()) });
const idempotencyKey = z.uuid().transform((value) => value.toLowerCase());

@Controller("characters")
@UseGuards(SessionGuard)
export class CharactersController {
  constructor(
    @Inject(CharactersService) private readonly characters: CharactersService,
    @Inject(EquipmentService) private readonly equipment: EquipmentService,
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
