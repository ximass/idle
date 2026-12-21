import { entityId as activityId, idempotencyKey, startActivityRequest, startTrioRequest } from "@medieval-rpg/contracts";
import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query, UseGuards } from "@nestjs/common";
import { z } from "zod";
import type { SessionPrincipal } from "../auth/auth.service.js";
import { CurrentSession, SessionGuard } from "../auth/session.guard.js";
import { readInput } from "../read-input.js";
import { ActivitiesService } from "./activities.service.js";

const reportQuery = z.object({ since: z.iso.datetime().transform((value) => new Date(value)) });
const sceneQuery = z.object({ watchingEncounter: z.string().regex(/^(0|[1-9]\d{0,9})$/).transform(Number).optional() });

@Controller("activities")
@UseGuards(SessionGuard)
export class ActivitiesController {
  constructor(@Inject(ActivitiesService) private readonly activities: ActivitiesService) {}

  @Post()
  start(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    const { reserved, ...selection } = readInput(startActivityRequest, body);
    return this.activities.startAtLocation(account.id, {
      ...selection,
      reserved: reserved.map(({ itemId, quantity }) => ({ itemId, quantity: BigInt(quantity) })),
      operationKey: readInput(idempotencyKey, key),
    });
  }

  @Post("trio")
  startTrio(@CurrentSession() { account }: SessionPrincipal, @Body() body: unknown, @Headers("idempotency-key") key: unknown) {
    const { reserved, ...selection } = readInput(startTrioRequest, body);
    return this.activities.startTrioAtLocation(account.id, {
      ...selection,
      reserved: reserved.map(({ itemId, quantity }) => ({ itemId, quantity: BigInt(quantity) })),
      operationKey: readInput(idempotencyKey, key),
    });
  }

  @Get()
  @Header("Cache-Control", "no-store")
  list(@CurrentSession() { account }: SessionPrincipal) {
    return this.activities.listActive(account.id);
  }

  @Get("latest")
  @Header("Cache-Control", "no-store")
  latest(@CurrentSession() { account }: SessionPrincipal) {
    return this.activities.listLatest(account.id);
  }

  @Get("locations")
  locations() {
    return this.activities.listLocations();
  }

  @Get("report")
  @Header("Cache-Control", "no-store")
  report(@CurrentSession() { account }: SessionPrincipal, @Query() query: unknown) {
    return this.activities.report(account.id, readInput(reportQuery, query).since);
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  reconcile(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.activities.reconcile(account.id, readInput(activityId, id));
  }

  @Get(":id/scene")
  @Header("Cache-Control", "no-store")
  scene(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown, @Query() query: unknown) {
    return this.activities.observe(account.id, readInput(activityId, id), readInput(sceneQuery, query).watchingEncounter);
  }

  @Get(":id/replay")
  @Header("Cache-Control", "no-store")
  replay(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.activities.replay(account.id, readInput(activityId, id));
  }

  @Get(":id/dungeon-debrief")
  @Header("Cache-Control", "no-store")
  dungeonDebrief(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.activities.dungeonDebrief(account.id, readInput(activityId, id));
  }

  @Post(":id/stop")
  @HttpCode(200)
  stop(@CurrentSession() { account }: SessionPrincipal, @Param("id") id: unknown) {
    return this.activities.stop(account.id, readInput(activityId, id));
  }
}
