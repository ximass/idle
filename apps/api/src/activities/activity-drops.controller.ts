import { entityId } from "@medieval-rpg/contracts";
import { Controller, Get, Header, HttpCode, Inject, Param, Post, UseGuards } from "@nestjs/common";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { ActivityDropsService } from "./activity-drops.service.js";
import { ActivitiesService } from "./activities.service.js";

@Controller("activity-drops")
@UseGuards(SessionGuard)
export class ActivityDropsController {
  constructor(
    @Inject(ActivityDropsService) private readonly drops: ActivityDropsService,
    @Inject(ActivitiesService) private readonly activities: ActivitiesService,
  ) {}

  @Get()
  @Header("Cache-Control", "no-store")
  list(@CurrentSession() { account }: SessionPrincipal) {
    return this.drops.list(account.id);
  }

  @Post(":id/settle")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  async settle(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    await this.activities.settleDrops(account.id, readInput(entityId, id));
    return this.drops.list(account.id);
  }
}
