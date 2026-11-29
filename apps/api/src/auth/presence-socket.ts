import { randomBytes } from "node:crypto";
import { Logger } from "@nestjs/common";
import type WebSocket from "ws";
import type { AuthService } from "./auth.service.js";
import { presencePingMs, type PresenceService } from "./presence.service.js";

const logger = new Logger("Presence");

export function handlePresenceSocket(socket: WebSocket, auth: AuthService, presence: PresenceService) {
  const authTimeout = setTimeout(() => socket.terminate(), 5_000);
  let heartbeat: ReturnType<typeof setInterval> | undefined;
  let release: (() => Promise<void>) | undefined;
  let outstandingPing: Buffer | undefined;

  function failed() {
    logger.warn("Falha ao registrar presença da conta.");
    socket.terminate();
  }

  socket.once("close", () => {
    clearTimeout(authTimeout);
    clearInterval(heartbeat);
    void release?.().catch(failed);
  });

  socket.once("message", (message, isBinary) => {
    void authenticate(message.toString(), isBinary).catch(failed);
  });

  async function authenticate(token: string, isBinary: boolean) {
    const session = !isBinary && /^[\w-]{43}$/.test(token) ? await auth.findSession(token) : undefined;
    const id = session === undefined || socket.readyState !== socket.OPEN ? null : await presence.open(session);
    if (session === undefined || id === null) {
      socket.close(1008);
      return;
    }

    release = () => presence.close(session.account.id, id);
    if (socket.readyState !== socket.OPEN) {
      await release();
      return;
    }
    clearTimeout(authTimeout);
    let lastPong = performance.now();
    socket.on("pong", (pong) => {
      if (!outstandingPing?.equals(pong)) return;
      outstandingPing = undefined;
      lastPong = performance.now();
      void presence.renew(session, id).then((active) => {
        if (!active) socket.close(1008);
        else if (socket.readyState === socket.OPEN) socket.send("alive");
      }).catch(failed);
    });

    heartbeat = setInterval(() => {
      if (performance.now() - lastPong >= 3 * presencePingMs) {
        socket.terminate();
        return;
      }
      if (socket.readyState === socket.OPEN) {
        outstandingPing = randomBytes(8);
        socket.ping(outstandingPing);
      }
    }, presencePingMs);
    socket.send("ready");
  }
}
