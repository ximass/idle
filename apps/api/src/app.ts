import "reflect-metadata";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { AuthModule } from "./auth/auth.module.js";
import { CharactersModule } from "./characters/characters.module.js";
import { connectDatabase } from "./db/database.module.js";
import { HealthController } from "./health.controller.js";

@Module({
  imports: [AuthModule, CharactersModule],
  controllers: [HealthController],
})
class AppModule {}

export function createApp(databaseUrl: string) {
  return NestFactory.create<NestFastifyApplication>(
    {
      module: AppModule,
      imports: [connectDatabase(databaseUrl)],
    },
    new FastifyAdapter(),
    { abortOnError: false },
  );
}
