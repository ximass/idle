import { Logger } from "@nestjs/common";
import { DrizzleQueryError } from "drizzle-orm";
import { expect, test, vi } from "vitest";
import { createApp } from "../src/app.js";
import { AuthService } from "../src/auth/auth.service.js";
import { hashPassword, verifyPassword } from "../src/auth/password.js";

test("usa salt independente em cada hash Argon2id e verifica a senha original", async () => {
  const password = "frase de teste com espaços ";
  const [first, second] = await Promise.all([hashPassword(password), hashPassword(password)]);
  expect(first).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/);
  expect(first).not.toBe(second);
  await expect(verifyPassword(password, first)).resolves.toBe(true);
  await expect(verifyPassword(password.trim(), first)).resolves.toBe(false);
  await expect(verifyPassword(password, `${first}$invalid`)).resolves.toBe(false);
});

test("limita tentativas locais por rota inclusive para payload inválido", async () => {
  const app = await createApp("postgresql://localhost/test");
  try {
    await app.init();
    const attempt = (url: string) => app.inject({ method: "POST", url, payload: {} });
    for (let index = 0; index < 10; index += 1) {
      expect((await attempt("/auth/register")).statusCode).toBe(400);
    }
    expect((await attempt("/auth/register")).statusCode).toBe(429);
    expect((await attempt("/auth/login")).statusCode).toBe(400);
  } finally {
    await app.close();
  }
});

test("uma falha no ORM omite os parâmetros da resposta e do log", async () => {
  const app = await createApp("postgresql://localhost/test");
  const log = vi.spyOn(Logger, "error").mockImplementation(() => {});
  try {
    vi.spyOn(app.get(AuthService), "login").mockRejectedValueOnce(
      new DrizzleQueryError("select", ["parâmetro interno"], new Error("falha de teste")),
    );
    await app.init();
    const response = await app.inject({
      method: "POST", url: "/auth/login", payload: { email: "auth@example.test", password: "fixture" },
    });
    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({ statusCode: 500, message: "Erro interno." });
    expect(log.mock.calls).toEqual([["Falha em consulta ao PostgreSQL.", "DatabaseExceptionFilter"]]);
  } finally {
    log.mockRestore();
    await app.close();
  }
});
