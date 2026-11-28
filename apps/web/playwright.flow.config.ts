import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";
import { defineConfig, devices } from "@playwright/test";

/**
 * Fluxo completo do Vertical Slice com a API compilada e o PostgreSQL de testes (M2.08).
 * O servidor `apps/api/test/e2e-server.mjs` aplica as migrations e permite avançar o relógio.
 */
const envFile = new URL("../../.env", import.meta.url);
if (existsSync(envFile)) loadEnvFile(envFile);

const apiPort = 3012;
const webPort = 5181;

export default defineConfig({
  testDir: "e2e-flow",
  workers: 1,
  timeout: 90_000,
  reporter: [["list"]],
  use: {
    baseURL: `http://127.0.0.1:${webPort}`,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    colorScheme: "dark",
    trace: "retain-on-failure",
  },
  projects: [
    { name: "mobile-320", use: { ...devices["Desktop Chrome"], viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true } },
    { name: "desktop-1280", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
  ],
  webServer: [
    {
      command: "pnpm --filter @medieval-rpg/api... run build && cd ../api && DATABASE_URL=\"$TEST_DATABASE_URL\" node dist/db/migrate.js && node test/e2e-server.mjs",
      url: `http://127.0.0.1:${apiPort}/health`,
      env: { API_PORT: String(apiPort) },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    {
      command: `pnpm exec vite build && pnpm exec vite preview --port ${webPort} --strictPort`,
      url: `http://127.0.0.1:${webPort}`,
      env: { WEB_API_TARGET: `http://127.0.0.1:${apiPort}` },
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
