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
import { handlePresenceSocket } from "./auth/presence-socket.js";
import { PresenceService } from "./auth/presence.service.js";
import { CharactersModule } from "./characters/characters.module.js";
import { connectDatabase } from "./db/database.module.js";
import { HealthController } from "./health.controller.js";

@Module({
  imports: [AuthModule, CharactersModule],
  controllers: [HealthController],
})
class AppModule {}

export async function createApp(
  databaseUrl: string, runtime: ActivityRuntime = { runners: [] }, options: { rankedArenaEnabled?: boolean } = {},
) {
  const adapter = new FastifyAdapter();
  const app = await NestFactory.create<NestFastifyApplication>(
    {
      module: AppModule,
      imports: [
        connectDatabase(databaseUrl), connectPresence(runtime.now ?? Date.now), connectActivities(runtime),
        connectArena(runtime.now ?? Date.now, options.rankedArenaEnabled ?? false),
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
