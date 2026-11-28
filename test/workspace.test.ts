import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

test("executa o simulador compilado com os pacotes do workspace", () => {
  const entrypoint = fileURLToPath(new URL("../apps/simulator/dist/cli.js", import.meta.url));
  const output = execFileSync(process.execPath, [entrypoint], {
    encoding: "utf8",
    timeout: 5_000,
  });

  expect(output.trim()).toBe("Simulador inicializado.");
});
