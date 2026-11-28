import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { DatabaseService } from "../src/db/database.service.js";

test("GET /health usa o banco e responde 503 sem expor falhas internas", async () => {
  const app = await createApp("postgresql://localhost/test");
  try {
    const ping = vi.spyOn(app.get(DatabaseService), "ping");
    ping.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("detalhes da conexão"));
    await app.init();

    const healthy = await app.inject({ method: "GET", url: "/health" });
    expect(healthy.statusCode).toBe(200);
    expect(healthy.json()).toEqual({ status: "ok" });
    expect(healthy.headers["cache-control"]).toBe("no-store");

    const unavailable = await app.inject({ method: "GET", url: "/health" });
    expect(unavailable.statusCode).toBe(503);
    expect(unavailable.json()).toEqual({ status: "unavailable" });
    expect(ping).toHaveBeenCalledTimes(2);
  } finally {
    await app.close();
  }
});
