import { idempotencyKey, questClaimParams } from "@medieval-rpg/contracts";
import { Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { QuestsService } from "./quests.service.js";

/** Missões introdutórias (M4.06.e2, D-332). Reivindicar exige `Idempotency-Key`; o cliente nunca envia progresso. */
@Controller("quests")
@UseGuards(SessionGuard)
export class QuestsController {
  constructor(@Inject(QuestsService) private readonly quests: QuestsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@CurrentSession() { account }: SessionPrincipal) {
    return this.quests.list(account.id);
  }

  @Post(":id/claim")
  @HttpCode(200)
  claim(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Headers("idempotency-key") key: unknown) {
    return this.quests.claim(account.id, readInput(questClaimParams, { id }).id, readInput(idempotencyKey, key));
  }
}
