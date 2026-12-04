import {
  idempotencyKey, merchantPurchaseRequest, merchantSaleRequest, recipePurchaseRequest,
} from "@medieval-rpg/contracts";
import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Post, UseGuards } from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { NpcsService } from "./npcs.service.js";

/** NPCs da Capital (M4.02, D-317). Toda compra ou venda exige `Idempotency-Key`. */
@Controller("capital")
@UseGuards(SessionGuard)
export class NpcsController {
  constructor(@Inject(NpcsService) private readonly npcs: NpcsService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  catalog(@CurrentSession() { account }: SessionPrincipal) {
    return this.npcs.catalog(account.id);
  }

  @Post("merchant/purchases")
  @HttpCode(200)
  buy(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    return this.npcs.buy(account.id, { ...readInput(merchantPurchaseRequest, body), operationKey: readInput(idempotencyKey, key) });
  }

  @Post("merchant/sales")
  @HttpCode(200)
  sell(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    return this.npcs.sell(account.id, { ...readInput(merchantSaleRequest, body), operationKey: readInput(idempotencyKey, key) });
  }

  @Post("recipe-vendor/purchases")
  @HttpCode(200)
  buyRecipe(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    return this.npcs.purchaseRecipe(account.id, { ...readInput(recipePurchaseRequest, body), operationKey: readInput(idempotencyKey, key) });
  }
}
