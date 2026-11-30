import type { VersionRef } from "@medieval-rpg/game-types";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { calibrationScenarioIds } from "./calibration.js";
import { formatCsv } from "./csv.js";
import { runExperiment } from "./experiment.js";
import {
  availableVersions, createScenario, mvpBuildScenarioIds, mvpBuildVersions, mvpStarterScenarioIds,
  mvpStarterVersions, mvpTrioScenario, scenarioIds, soloReferenceScenarioIds,
} from "./scenarios.js";

const defaults = { scenario: "pve-solo", seed: "m1-simulator", runs: "1", format: "json" };

function describeVersion({ engineVersion, contentVersion, schemaVersion }: VersionRef): string {
  return `  motor ${engineVersion} · conteúdo ${contentVersion} · schema ${schemaVersion}`;
}

function usage(): string {
  return [
    "Simulador de combate medieval",
    "",
    `  --scenario <id>            ${scenarioIds.join(", ")} (padrão ${defaults.scenario})`,
    `  --seed <texto>             Semente base (padrão ${defaults.seed})`,
    `  --runs <n>                 Número de execuções (padrão ${defaults.runs})`,
    `  --format <json|csv>        Formato da saída (padrão ${defaults.format})`,
    "  --engine-version <versão>  Versão do motor",
    "  --content-version <versão> Versão do catálogo",
    "  --schema-version <n>       Versão do schema de combate",
    "  --trace                    Incluir eventos detalhados",
    "  --benchmark                Medir tempo real, throughput e pico de RSS",
    "  -h, --help                 Mostrar esta ajuda",
    "",
    "Combinações dos cenários principais, em ordem de preferência automática",
    ...availableVersions.map(describeVersion),
    "",
    "Cenários de calibração (motor com habilidades)",
    ...calibrationScenarioIds.map((id) => `  ${id}`),
    `  ${mvpTrioScenario.id} (conteúdo ${mvpTrioScenario.versions.contentVersion})`,
    ...soloReferenceScenarioIds.map((id) => `  ${id}`),
    "",
    "Cenários pve-mvp-build-* (a primeira combinação é o padrão)",
    ...mvpBuildVersions.map(describeVersion),
    ...mvpBuildScenarioIds.map((id) => `  ${id}`),
    "",
    "Cenários pve-mvp-starter-*",
    describeVersion(mvpStarterVersions),
    ...mvpStarterScenarioIds.map((id) => `  ${id}`),
    "",
  ].join("\n");
}

function positiveInteger(value: string, flag: string): number {
  const integer = Number(value);
  if (!/^[1-9][0-9]*$/.test(value) || !Number.isSafeInteger(integer)) {
    throw new RangeError(`${flag} exige um inteiro decimal positivo em faixa segura`);
  }
  return integer;
}

export function main(args = process.argv.slice(2)): number {
  try {
    const { values } = parseArgs({
      args,
      options: {
        scenario: { type: "string", default: defaults.scenario },
        seed: { type: "string", default: defaults.seed },
        runs: { type: "string", default: defaults.runs },
        format: { type: "string", default: defaults.format },
        "engine-version": { type: "string" },
        "content-version": { type: "string" },
        "schema-version": { type: "string" },
        trace: { type: "boolean", default: false },
        benchmark: { type: "boolean", default: false },
        help: { type: "boolean", short: "h" },
      },
    });
    if (values.help) {
      process.stdout.write(usage());
      return 0;
    }
    if (values.format !== "json" && values.format !== "csv") {
      throw new RangeError("--format aceita json ou csv");
    }
    const runs = positiveInteger(values.runs, "--runs");
    const engineVersion = values["engine-version"];
    const contentVersion = values["content-version"];
    const schemaVersion = values["schema-version"];
    const scenario = createScenario(values.scenario, {
      ...(engineVersion === undefined ? {} : { engineVersion }),
      ...(contentVersion === undefined ? {} : { contentVersion }),
      ...(schemaVersion === undefined
        ? {}
        : { schemaVersion: positiveInteger(schemaVersion, "--schema-version") }),
    });

    const startedAt = values.benchmark ? performance.now() : undefined;
    const report = runExperiment(scenario, { baseSeed: values.seed, runs, trace: values.trace });
    const elapsedMs = startedAt === undefined ? undefined : performance.now() - startedAt;
    const output =
      elapsedMs === undefined
        ? report
        : {
            ...report,
            benchmark: {
              elapsedMs,
              runsPerSecond: elapsedMs > 0 ? (1_000 * runs) / elapsedMs : null,
              peakRssBytes: process.resourceUsage().maxRSS * 1_024,
              nodeVersion: process.version,
              platform: process.platform,
              arch: process.arch,
            },
          };
    process.stdout.write(serializeReport(output, values.format));
    return report.outcomes.failed > 0 ? 1 : 0;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    process.stderr.write(`Erro no simulador: ${message}\n`);
    return 1;
  }
}

function serializeReport(report: object, format: "json" | "csv"): string {
  return format === "csv" ? formatCsv(report) : `${JSON.stringify(report, null, 2)}\n`;
}

if (import.meta.main) {
  process.exitCode = main();
}
