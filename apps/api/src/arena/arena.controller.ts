import { arenaConfigurationRequest, entityId as matchId, idempotencyKey, startTrainingRequest } from "@medieval-rpg/contracts";
import { Body, Controller, Get, Header, Headers, Inject, Param, Post, Put, UseGuards } from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { ArenaService } from "./arena.service.js";

@Controller("arena")
@UseGuards(SessionGuard)
export class ArenaController {
  constructor(@Inject(ArenaService) private readonly arena: ArenaService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  overview(@CurrentSession() { account }: SessionPrincipal) {
    return this.arena.overview(account.id);
  }

  @Put("configuration")
  configure(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown) {
    return this.arena.setConfiguration(account.id, readInput(arenaConfigurationRequest, body));
  }

  @Post("training")
  train(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    const operationKey = readInput(idempotencyKey, key);
    return this.arena.startTraining(account.id, operationKey, readInput(startTrainingRequest, body).opponent);
  }

  @Get("training")
  @Header("Cache-Control", "no-store")
  history(@CurrentSession() { account }: SessionPrincipal) {
    return this.arena.listTraining(account.id);
  }

  @Get("training/:id/replay")
  @Header("Cache-Control", "no-store")
  replay(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.arena.replay(account.id, readInput(matchId, id));
  }
}
