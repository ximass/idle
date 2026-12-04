import {
  idempotencyKey, marketBrowseQuery, marketListingParams, marketListingRequest, marketMineQuery, marketPurchaseRequest,
  marketTradesQuery,
} from "@medieval-rpg/contracts";
import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query, UseGuards } from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { MarketService } from "./market.service.js";

/** Mercado entre jogadores (M4.03). Anunciar, comprar e cancelar exigem `Idempotency-Key`. */
@Controller("market")
@UseGuards(SessionGuard)
export class MarketController {
  constructor(@Inject(MarketService) private readonly market: MarketService) {}

  @Post("listings")
  create(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    return this.market.create(account.id, { ...readInput(marketListingRequest, body), operationKey: readInput(idempotencyKey, key) });
  }

  @Post("listings/:id/cancel")
  @HttpCode(200)
  cancel(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Headers("idempotency-key") key: unknown) {
    return this.market.cancel(account.id, readInput(marketListingParams, { id }).id, readInput(idempotencyKey, key));
  }

  @Post("listings/:id/purchase")
  @HttpCode(200)
  purchase(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    return this.market.purchase(account.id, readInput(marketListingParams, { id }).id, {
      ...readInput(marketPurchaseRequest, body), operationKey: readInput(idempotencyKey, key),
    });
  }

  /** Anúncios compráveis, do menor preço ao maior. Para o menor preço de um item: `?itemId=<id>&limit=1`. */
  @Get("listings")
  @Header("Cache-Control", "no-store")
  browse(@CurrentSession() { account }: SessionPrincipal, @Query() query: unknown) {
    return this.market.browse(account.id, readInput(marketBrowseQuery, query));
  }

  @Get("trades")
  @Header("Cache-Control", "no-store")
  trades(@CurrentSession() { account }: SessionPrincipal, @Query() query: unknown) {
    return this.market.trades(account.id, readInput(marketTradesQuery, query));
  }

  @Get("listings/mine")
  @Header("Cache-Control", "no-store")
  mine(@CurrentSession() { account }: SessionPrincipal, @Query() query: unknown) {
    return this.market.mine(account.id, readInput(marketMineQuery, query));
  }
}
