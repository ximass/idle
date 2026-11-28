import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { DatabaseService } from "./db/database.service.js";
import { HealthController } from "./health.controller.js";

@Module({ controllers: [HealthController] })
class AppModule {}

export function createApp(databaseUrl: string) {
  return NestFactory.create<NestFastifyApplication>(
    {
      module: AppModule,
      providers: [{ provide: DatabaseService, useFactory: () => new DatabaseService(databaseUrl) }],
    },
    new FastifyAdapter(),
    { abortOnError: false },
  );
}
