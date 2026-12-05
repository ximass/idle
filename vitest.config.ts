import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["{apps,packages,test}/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    // Testes de equivalência longos (12 h de atividade) levam cerca de 4,5 s isolados e passam de 5 s sob carga paralela.
    testTimeout: 15_000,
  },
});
