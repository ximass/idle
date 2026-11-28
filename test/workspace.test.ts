import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const entrypoint = fileURLToPath(new URL("../apps/simulator/dist/cli.js", import.meta.url));

function runCli(...args: string[]) {
  return spawnSync(process.execPath, [entrypoint, ...args], {
    encoding: "utf8",
    timeout: 5_000,
  });
}

test("executa o simulador compilado com resultados reproduzíveis", () => {
  const args = ["--scenario", "pvp-trio", "--seed", "ci", "--runs", "3"];
  const first = runCli(...args);
  expect(first.stderr).toBe("");
  expect(first.status).toBe(0);
  const report: unknown = JSON.parse(first.stdout);
  expect(report).toMatchObject({
    configuration: { scenarioId: "pvp-trio", baseSeed: "ci", runs: 3, trace: false },
    outcomes: { completed: 3, failed: 0 },
    technicalFailures: [],
    traces: null,
  });
  expect(runCli(...args).stdout).toBe(first.stdout);
});

test("seleciona versões e exporta CSV com trace", () => {
  const result = runCli(
    "--format", "csv",
    "--seed", '=teste, "com aspas"\n',
    "--engine-version", "0.1.0-experimental.3",
    "--schema-version", "1",
    "--trace",
  );
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
  const [header, row] = result.stdout.split("\r\n");
  expect(header).toContain("configuration.versions.engineVersion");
  expect(header).toContain("configuration.baseSeed,configuration.seedDerivation");
  expect(header).toContain("technicalFailures,traces");
  expect(header).toContain("outcomes.timeoutDraws,outcomes.mutualEliminationDraws");
  expect(row).toContain('0.1.0-experimental.3,0.1.0-experimental.1,1');
  expect(row).toContain('"""=teste, \\""com aspas\\""\\n"""');
  expect(row).toContain('""kind"":""basic-attack""');
});

test("executa um cenário de calibração pelo CLI compilado", () => {
  const scenarioId = "pvp-sustain-no-healing";
  const result = runCli("--scenario", scenarioId, "--runs", "3");
  expect(result.status).toBe(0);
  expect(result.stderr).toBe("");
  const report: unknown = JSON.parse(result.stdout);
  expect(report).toMatchObject({
    configuration: { scenarioId, runs: 3, versions: { contentVersion: "0.1.0-experimental.3" } },
    outcomes: { completed: 3, failed: 0 },
    teams: { reference: { hps: 0 }, opponent: { hps: 0 } },
  });
});

test("separa as medidas de tempo real do relatório de resultados", () => {
  const normal = runCli();
  const timed = runCli("--benchmark");
  expect(normal.status).toBe(0);
  expect(timed.status).toBe(0);
  const report = JSON.parse(timed.stdout);
  expect(report.benchmark).toMatchObject({
    nodeVersion: process.version,
    platform: process.platform,
    arch: process.arch,
  });
  expect(report.benchmark.elapsedMs).toBeGreaterThan(0);
  expect(report.benchmark.runsPerSecond).toBeGreaterThan(0);
  expect(report.benchmark.peakRssBytes).toBeGreaterThan(0);
  const { benchmark, ...deterministic } = report;
  expect(benchmark).toBeDefined();
  expect(deterministic).toEqual(JSON.parse(normal.stdout));
});

test.each([
  ["--scenario", "unknown"],
  ["--runs", "0"],
  ["--runs", "9007199254740992"],
  ["--runs", "1e3"],
  ["--seed", ""],
  ["--format", "xml"],
  ["--content-version", "0.1.0-experimental.1", "--engine-version", "0.1.0-experimental.4"],
  ["--schema-version", "2"],
  ["--unknown"],
  ["--runs"],
])("rejeita argumentos inválidos %s", (...args) => {
  const result = runCli(...args);
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("Erro no simulador");
});
