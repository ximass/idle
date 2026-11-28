import { expect, test } from "vitest";
import { readApiPort, readDatabaseUrl } from "../src/config.js";

test("aceita URLs dos dois protocolos PostgreSQL e uma senha codificada", () => {
  for (const scheme of ["postgres", "postgresql"]) {
    const url = `${scheme}://local:p%40ss@127.0.0.1:5432/test`;
    expect(readDatabaseUrl(url)).toBe(url);
  }
});

test.each([
  undefined,
  "",
  "not-a-url",
  "https://localhost/db",
  "postgresql://localhost/",
  "postgresql:///db",
  "postgresql://local:sensitive%ZZ@localhost/db",
])("rejeita URL inválida do banco sem incluir seu valor", (value) => {
  expect(() => readDatabaseUrl(value)).toThrowError(
    new Error("DATABASE_URL deve ser uma URL PostgreSQL com host e banco de dados."),
  );
});

test("aceita a porta padrão e os limites de portas configuráveis", () => {
  expect(readApiPort(undefined)).toBe(3000);
  expect(readApiPort("1")).toBe(1);
  expect(readApiPort("65535")).toBe(65535);
});

test.each(["", "0", "-1", "65536", "3e3", "3000.5", " 3000"])(
  "rejeita a porta de API inválida %j",
  (value) => expect(() => readApiPort(value)).toThrow("API_PORT"),
);
