import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { connectActivities } from "./activities/activities.module.js";
import type { ActivityRuntime } from "./activities/activities.service.js";
import { AuthModule } from "./auth/auth.module.js";
import { CharactersModule } from "./characters/characters.module.js";
import { connectDatabase } from "./db/database.module.js";
import { HealthController } from "./health.controller.js";

@Module({
  imports: [AuthModule, CharactersModule],
  controllers: [HealthController],
})
class AppModule {}

export function createApp(databaseUrl: string, runtime: ActivityRuntime = { runners: [] }) {
  return NestFactory.create<NestFastifyApplication>(
    {
      module: AppModule,
      imports: [connectDatabase(databaseUrl), connectActivities(runtime)],
    },
    new FastifyAdapter(),
    { abortOnError: false },
  );
}
