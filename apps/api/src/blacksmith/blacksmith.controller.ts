import {
  enhanceRequest, entityId, idempotencyKey, recyclingConfirmRequest, recyclingPreviewRequest, recyclingRuleRequest,
} from "@medieval-rpg/contracts";
import {
  Body, Controller, Delete, Get, Header, Headers, HttpCode, Inject, Param, Post, Put, UseGuards,
} from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { EnhancementService } from "./enhancement.service.js";
import { RecyclingService } from "./recycling.service.js";

/**
 * Ferreiro da Capital (M4.02). Tentativas, reciclagem e criação de regras exigem `Idempotency-Key`; a atualização e a
 * exclusão de regras são idempotentes por natureza (estado absoluto) e não a exigem.
 */
@Controller("blacksmith")
@UseGuards(SessionGuard)
export class BlacksmithController {
  constructor(
    @Inject(EnhancementService) private readonly enhancement: EnhancementService,
    @Inject(RecyclingService) private readonly recycling: RecyclingService,
  ) {}

  @Get("enhancement/:equipmentId")
  @Header("Cache-Control", "no-store")
  quote(@CurrentSession() { account }: SessionPrincipal, @Param("equipmentId") equipmentId: unknown) {
    return this.enhancement.quote(account.id, readInput(entityId, equipmentId));
  }

  @Post("enhancement")
  enhance(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    return this.enhancement.enhance(account.id, { ...readInput(enhanceRequest, body), operationKey: readInput(idempotencyKey, key) });
  }

  @Post("recycling/preview")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  preview(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown) {
    return this.recycling.preview(account.id, readInput(recyclingPreviewRequest, body).selection);
  }

  @Post("recycling/confirm")
  @HttpCode(200)
  confirm(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    return this.recycling.confirm(account.id, { ...readInput(recyclingConfirmRequest, body), operationKey: readInput(idempotencyKey, key) });
  }

  @Get("recycling/rules")
  @Header("Cache-Control", "no-store")
  rules(@CurrentSession() { account }: SessionPrincipal) {
    return this.recycling.listRules(account.id);
  }

  @Post("recycling/rules")
  createRule(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    return this.recycling.createRule(account.id, { ...readInput(recyclingRuleRequest, body), operationKey: readInput(idempotencyKey, key) });
  }

  @Put("recycling/rules/:id")
  updateRule(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Body() body: unknown) {
    return this.recycling.updateRule(account.id, readInput(entityId, id), readInput(recyclingRuleRequest, body));
  }

  @Delete("recycling/rules/:id")
  @HttpCode(204)
  deleteRule(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.recycling.deleteRule(account.id, readInput(entityId, id));
  }
}
