import { classIds } from "@medieval-rpg/game-types";
import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Param, Post, Put, UseGuards } from "@nestjs/common";
import { z } from "zod";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { CharactersService } from "./characters.service.js";

const characterId = z.uuidv7();
const newCharacter = z.strictObject({
  name: z.string().trim().min(1).max(32).refine((value) => value.isWellFormed() && !/[\p{Cc}]/u.test(value)),
  classId: z.enum(classIds),
  slot: z.int().min(1).max(3),
});
const points = z.int().nonnegative();
const attributeAllocation = z.strictObject({
  strength: points, intelligence: points, vitality: points, agility: points, spirit: points,
});

@Controller("characters")
@UseGuards(SessionGuard)
export class CharactersController {
  constructor(@Inject(CharactersService) private readonly characters: CharactersService) {}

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

  @Delete(":id")
  @HttpCode(204)
  delete(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.characters.delete(account.id, readInput(characterId, id));
  }
}
