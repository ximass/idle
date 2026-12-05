import "reflect-metadata";
import websocket from "@fastify/websocket";
import { Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { FastifyAdapter, type NestFastifyApplication } from "@nestjs/platform-fastify";
import { connectActivities } from "./activities/activities.module.js";
import { connectArena } from "./arena/arena.module.js";
import type { ActivityRuntime } from "./activities/activities.service.js";
import { AuthModule, connectPresence } from "./auth/auth.module.js";
import { AuthService } from "./auth/auth.service.js";
import { connectBlacksmith } from "./blacksmith/blacksmith.module.js";
import { injectedEnhancementRoll } from "./blacksmith/enhancement-roll.js";
import { handlePresenceSocket } from "./auth/presence-socket.js";
import { PresenceService } from "./auth/presence.service.js";
import { CharactersModule } from "./characters/characters.module.js";
import { connectDatabase } from "./db/database.module.js";
import { capitalContent, validateDustSources } from "./economy/capital-content.js";
import { HealthController } from "./health.controller.js";
import { connectMarket } from "./market/market.module.js";
import { NpcsModule } from "./npcs/npcs.module.js";
import { ProfessionsModule } from "./professions/professions.module.js";
import { QuestsModule } from "./quests/quests.module.js";

@Module({
  imports: [AuthModule, CharactersModule, ProfessionsModule, NpcsModule, QuestsModule],
  controllers: [HealthController],
})
class AppModule {}

/**
 * Dependências injetáveis do processo. `enhancementRoll` existe só para testes de integração com sorteio controlado;
 * a API de produção nunca o define, e nenhuma rota o expõe.
 */
export interface AppRuntime extends ActivityRuntime {
  readonly enhancementRoll?: () => number;
}

export async function createApp(
  databaseUrl: string, runtime: AppRuntime = { runners: [] }, options: { rankedArenaEnabled?: boolean } = {},
) {
  // O sorteio do aprimoramento é do servidor: em produção nenhuma fonte injetada é aceita, nem por engano de configuração.
  if (runtime.enhancementRoll !== undefined && process.env.NODE_ENV === "production") {
    throw new Error("O sorteio do aprimoramento não pode ser injetado em produção.");
  }
  validateDustSources(capitalContent.enhancement.dustItemId, runtime.runners);
  const adapter = new FastifyAdapter();
  const app = await NestFactory.create<NestFastifyApplication>(
    {
      module: AppModule,
      imports: [
        connectDatabase(databaseUrl), connectPresence(runtime.now ?? Date.now), connectActivities(runtime),
        connectArena(runtime.now ?? Date.now, options.rankedArenaEnabled ?? false),
        connectMarket(runtime.now ?? Date.now),
        connectBlacksmith(runtime.enhancementRoll === undefined ? undefined : injectedEnhancementRoll(runtime.enhancementRoll)),
      ],
    },
    adapter,
    { abortOnError: false },
  );
  const server = adapter.getInstance();
  server.register(websocket, { options: { maxPayload: 128 } });
  const auth = app.get(AuthService);
  const presence = app.get(PresenceService);
  server.register((scope, _options, done) => {
    scope.get("/presence", { websocket: true }, (socket) => handlePresenceSocket(socket, auth, presence));
    done();
  });
  return app;
}
