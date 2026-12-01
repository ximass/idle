import {
  arenaConfigurationRequest, arenaRankingPage, entityId as matchId, idempotencyKey, startRankedRequest, startTrainingRequest,
} from "@medieval-rpg/contracts";
import { Body, Controller, Get, Header, Headers, Inject, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { ArenaService } from "./arena.service.js";
import { RankedArenaService } from "./ranked-arena.service.js";

@Controller("arena")
@UseGuards(SessionGuard)
export class ArenaController {
  constructor(
    @Inject(ArenaService) private readonly arena: ArenaService,
    @Inject(RankedArenaService) private readonly ranked: RankedArenaService,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  async overview(@CurrentSession() { account }: SessionPrincipal) {
    return { ...await this.arena.overview(account.id), rankedEnabled: this.ranked.enabled };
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

  @Get("ranked")
  @Header("Cache-Control", "no-store")
  rankedOverview(@CurrentSession() { account }: SessionPrincipal) {
    return this.ranked.overview(account.id);
  }

  @Post("ranked")
  startRanked(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    readInput(startRankedRequest, body);
    return this.ranked.start(account.id, readInput(idempotencyKey, key));
  }

  @Get("ranked/history")
  @Header("Cache-Control", "no-store")
  rankedHistory(@CurrentSession() { account }: SessionPrincipal) {
    return this.ranked.history(account.id);
  }

  @Get("ranked/ranking")
  @Header("Cache-Control", "no-store")
  ranking(@CurrentSession() { account }: SessionPrincipal, @Query("page") page: unknown) {
    return this.ranked.ranking(account.id, readInput(arenaRankingPage, page));
  }

  @Get("ranked/:id")
  @Header("Cache-Control", "no-store")
  rankedMatch(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.ranked.match(account.id, readInput(matchId, id));
  }

  @Get("ranked/:id/replay")
  @Header("Cache-Control", "no-store")
  rankedReplay(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.ranked.replay(account.id, readInput(matchId, id));
  }
}
