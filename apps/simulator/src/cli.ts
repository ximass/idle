import { mvpRankedArena } from "@medieval-rpg/game-content";
import type { VersionRef } from "@medieval-rpg/game-types";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { compareDungeonWithSolo } from "./activity.js";
import { type BuildOptions, buildProfiles, buildVariants } from "./builds.js";
import { calibrationScenarioIds } from "./calibration.js";
import { formatCsv } from "./csv.js";
import { runExperiment } from "./experiment.js";
import { simulateRankedPopulation } from "./ranked-population.js";
import { compareSoloCareers, simulatePvpMatrix } from "./six-classes.js";
import {
  availableVersions, createScenario, mvpBuildScenarioIds, mvpBuildVersions, mvpStarterScenarioIds,
  mvpStarterVersions, mvpTrioScenario, scenarioIds, soloReferenceScenarioIds,
} from "./scenarios.js";

const defaults = { scenario: "pve-solo", seed: "m1-simulator", runs: "1", format: "json" };
const activities = ["dungeon-vs-solo", "solo-career", "pvp-matrix", "ranked-population"] as const;
const activityDefaults = {
  "dungeon-vs-solo": { level: "6", hours: "12", runs: "1" },
  "solo-career": { level: "1", hours: "12", runs: "100" },
  "pvp-matrix": { level: "10", hours: "12", runs: "20" },
} as const;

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
    "  --activity <id>            Relatórios de atividades com as seis classes:",
    "                               dungeon-vs-solo  dungeon Normal contra expedições solo por personagem-hora",
    "                               solo-career      progressão solo desde o nível 1 e encontros isolados",
    "                               pvp-matrix       20 × 20 pares ordenados de trios na arena",
    "                               ranked-population  demanda sintética de matchmaking ranqueado em 24 h",
    "  --ranked                  Usar as regras experimentais da ranqueada na matriz PvP",
    "  --level <n>                Nível dos personagens (padrão 6 na dungeon e 10 na matriz PvP)",
    "  --hours <n>                Horas por atividade; na progressão solo, horas totais (padrão 12)",
    "  --session-minutes <n>      Duração de cada expedição na progressão solo (padrão 60)",
    `  --profile <perfil>         ${buildProfiles.join(", ")} (padrão reference)`,
    "  --variant <1|2|3>          Suprema e par de passivas dos perfis planejados (padrão 1)",
    "                             Nas atividades, --runs vale por par ordenado (padrão 20) ou por",
    "                             monstro e nível nos encontros isolados (padrão 100; 0 omite)",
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
        runs: { type: "string" },
        format: { type: "string", default: defaults.format },
        "engine-version": { type: "string" },
        "content-version": { type: "string" },
        "schema-version": { type: "string" },
        trace: { type: "boolean", default: false },
        benchmark: { type: "boolean", default: false },
        activity: { type: "string" },
        ranked: { type: "boolean" },
        level: { type: "string" },
        hours: { type: "string" },
        "session-minutes": { type: "string", default: "60" },
        profile: { type: "string", default: "reference" },
        variant: { type: "string", default: "1" },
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
    if (values.ranked && values.activity !== "pvp-matrix") throw new RangeError("--ranked exige --activity pvp-matrix");
    if (values.activity !== undefined) {
      const activity = activities.find((id) => id === values.activity);
      if (activity === undefined) throw new RangeError(`--activity aceita ${activities.join(", ")}`);
      if (activity === "ranked-population") {
        const report = simulateRankedPopulation(values.seed);
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.scenarios) : serializeReport(report, "json"));
        return 0;
      }
      const fallback = activityDefaults[activity];
      const level = positiveInteger(values.level ?? fallback.level, "--level");
      const hours = positiveInteger(values.hours ?? fallback.hours, "--hours");
      const build = buildOptions(values.profile, values.variant);
      if (activity === "dungeon-vs-solo") {
        if (hours > 12) throw new RangeError("--hours aceita até 12");
        const report = compareDungeonWithSolo({ baseSeed: values.seed, level, hours, build });
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.compositions) : serializeReport(report, "json"));
        return 0;
      }
      if (activity === "solo-career") {
        if (hours > 168) throw new RangeError("--hours aceita até 168 na progressão solo");
        const sessionMinutes = positiveInteger(values["session-minutes"], "--session-minutes");
        if (sessionMinutes > 720) throw new RangeError("--session-minutes aceita até 720");
        const encounterRuns = values.runs === "0" ? 0 : positiveInteger(values.runs ?? fallback.runs, "--runs");
        const report = compareSoloCareers({ baseSeed: values.seed, hours, sessionMinutes, encounterRuns, ...build });
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.careers) : serializeReport(report, "json"));
        return 0;
      }
      if (level > 100) throw new RangeError("--level aceita até 100 na matriz PvP");
      const runs = positiveInteger(values.runs ?? fallback.runs, "--runs");
      const report = simulatePvpMatrix({ baseSeed: values.seed, level, runs, ...build }, values.ranked ? mvpRankedArena : undefined);
      process.stdout.write(values.format === "csv" ? formatRowsCsv(report.compositions) : serializeReport(report, "json"));
      return 0;
    }
    const runs = positiveInteger(values.runs ?? defaults.runs, "--runs");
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

function buildOptions(profile: string, variant: string): BuildOptions {
  const selectedProfile = buildProfiles.find((id) => id === profile);
  if (selectedProfile === undefined) throw new RangeError(`--profile aceita ${buildProfiles.join(", ")}`);
  const selectedVariant = buildVariants.find((id) => String(id) === variant);
  if (selectedVariant === undefined) throw new RangeError("--variant aceita 1, 2 ou 3");
  return { profile: selectedProfile, variant: selectedVariant };
}

/** Uma linha por composição ou personagem; a configuração e os resumos ficam no JSON. */
function formatRowsCsv(rows: readonly object[]): string {
  return rows.map((row, index) => {
    const csv = formatCsv(row).split("\r\n");
    return index === 0 ? `${csv[0]}\r\n${csv[1]}\r\n` : `${csv[1]}\r\n`;
  }).join("");
}

function serializeReport(report: object, format: "json" | "csv"): string {
  return format === "csv" ? formatCsv(report) : `${JSON.stringify(report, null, 2)}\n`;
}

if (import.meta.main) {
  process.exitCode = main();
}
