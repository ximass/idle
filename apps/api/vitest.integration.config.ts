import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig } from "vitest/config";

const envFile = new URL("../../.env", import.meta.url);
if (existsSync(envFile)) loadEnvFile(envFile);

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/*.integration.ts"],
    // Os arquivos rodam em paralelo contra o mesmo PostgreSQL; sob essa carga, testes de 1 a 2 s isolados passam de 5 s.
    testTimeout: 15_000,
  },
});
