import {
  entityId as characterId, idempotencyKey, startCraftingRequest, startGatheringRequest, craftingQuoteRequest,
} from "@medieval-rpg/contracts";
import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { ProfessionsService } from "./professions.service.js";

/** Rotas de coleta e fabricação. O encerramento usa `POST /activities/:id/stop`. */
@Controller()
@UseGuards(SessionGuard)
export class ProfessionsController {
  constructor(@Inject(ProfessionsService) private readonly professions: ProfessionsService) {}

  @Get("professions")
  @Header("Cache-Control", "no-store")
  catalog(@CurrentSession() { account }: SessionPrincipal) {
    return this.professions.catalog(account.id);
  }

  @Get("characters/:id/professions")
  @Header("Cache-Control", "no-store")
  progress(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.professions.progress(account.id, readInput(characterId, id));
  }

  @Post("professions/gathering")
  startGathering(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    const { characterId: character, nodeId } = readInput(startGatheringRequest, body);
    return this.professions.startGathering(account.id, { characterId: character, nodeId, operationKey: readInput(idempotencyKey, key) });
  }

  @Post("professions/crafting")
  startCrafting(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    const { characterId: character, queue } = readInput(startCraftingRequest, body);
    return this.professions.startCrafting(account.id, { characterId: character, queue, operationKey: readInput(idempotencyKey, key) });
  }

  @Post("professions/crafting/quote")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  quote(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown) {
    const { characterId: character, queue } = readInput(craftingQuoteRequest, body);
    return this.professions.quote(account.id, { characterId: character, queue });
  }
}
