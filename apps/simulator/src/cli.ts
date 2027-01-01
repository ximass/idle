import { currentContent, rebalancedArenaTraining, rebalancedRankedArena, unifiedArenaTraining, unifiedRankedArena } from "@medieval-rpg/game-content";
import type { VersionRef } from "@medieval-rpg/game-types";
import { performance } from "node:perf_hooks";
import { parseArgs } from "node:util";
import { compareDungeonWithSolo, type PotionPolicy } from "./activity.js";
import { type BuildOptions, buildProfiles, buildVariants } from "./builds.js";
import { calibrationScenarioIds } from "./calibration.js";
import { formatCsv } from "./csv.js";
import { economyProfileIds, simulateEconomy } from "./economy.js";
import { economyReference } from "./economy-reference.js";
import { runExperiment } from "./experiment.js";
import { areaSkillParts, simulateAreaSkills } from "./area-skills.js";
import { simulateLocationReport } from "./location-report.js";
import { pacedReportLocationIds, simulatePacedDungeon, simulatePacedLocation } from "./paced.js";
import { simulateRankedPopulation } from "./ranked-population.js";
import { compareSoloCareers, simulatePvpMatrix } from "./six-classes.js";
import { simulateWaveReport } from "./waves.js";
import {
  availableVersions, createScenario, mvpBuildScenarioIds, mvpBuildVersions, mvpStarterScenarioIds,
  mvpStarterVersions, mvpTrioScenario, scenarioIds, soloReferenceScenarioIds,
} from "./scenarios.js";
import {
  findSimulationTarget, locationIds, resolveDungeonActivity, resolveSoloActivity, simulationTargets,
} from "./targets.js";

const defaults = { scenario: "pve-solo", seed: "m1-simulator", runs: "1", format: "json" };
const activities = ["dungeon-vs-solo", "solo-career", "solo-location", "pvp-matrix", "ranked-population", "economy", "economy-reference", "waves", "area-skills"] as const;
const activityDefaults = {
  "dungeon-vs-solo": { level: "6", hours: "12", runs: "1" },
  "solo-career": { level: "1", hours: "12", runs: "100" },
  "solo-location": { level: "10", hours: "12", runs: "1" },
  "pvp-matrix": { level: "10", hours: "12", runs: "20" },
  waves: { level: "1", hours: "12", runs: "200" },
  "area-skills": { level: "1", hours: "4", runs: "4" },
} as const;
/** Atividades que executam definições de um alvo de simulação; as demais usam a arena e a Alpha. */
const targetActivities: readonly string[] = ["dungeon-vs-solo", "solo-career", "solo-location"];
/** Atividades que aceitam reserva de poções. */
const potionActivities: readonly string[] = ["dungeon-vs-solo", "solo-location"];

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
    "                               solo-location    uma localidade solo por classe, perfil e nível: encontros por monstro,",
    "                                                vitórias, derrotas, XP, ouro e itens por hora, horas por nível",
    "                               pvp-matrix       20 × 20 pares ordenados de trios na arena",
    "                               ranked-population  demanda sintética de matchmaking ranqueado em 24 h",
    "                               economy          contas sintéticas por perfil: ledger de ouro, pilhas e equipamentos",
    "                                                por fluxo e dia (M4.07.c; perfis experimentais de E-02)",
    "                               economy-reference  tabelas do conteúdo vigente: custo esperado do aprimoramento,",
    "                                                preço efetivo do pó e arbitragem do Mercador contra a fabricação",
    "                               waves            Campos Verdes: executor atual contra os três ritmos de ondas, por",
    "                                                classe e nível (--levels, padrão 1,5,10; --hours por célula;",
    "                                                --runs sementes de recruta, padrão 200). Com --location, a",
    "                                                calibração da etapa 3e de uma localidade ou do Covil",
    `                                                (${pacedReportLocationIds.join(", ")})`,
    "                               area-skills      habilidades vigentes contra a reformulação de",
    "                                                docs/habilidades-em-area.md: expedições, Clareira, Covil e arenas",
    "                                                (--hours por célula, padrão 4; --runs por par na arena, padrão 4).",
    `                                                --parts ${areaSkillParts.join(",")} separa o trabalho entre processos`,
    "  --days <n>                 Dias simulados na economy (1 a 60, padrão 7)",
    "  --balance <d351|recalibrated>  Comparar ondas por localidade ou arena com inventário vigente",
    "  --ranked                  Usar as regras experimentais da ranqueada na matriz PvP",
    `  --target <id>              Alvo de simulação: ${simulationTargets.map(({ id }) => id).join(", ")} (padrão alpha)`,
    "                             Vale para dungeon-vs-solo, solo-career e solo-location",
    "  --location <id>            Localidade solo do alvo (padrão: a primeira do alvo)",
    "  --dungeon <id>             Dungeon do alvo na dungeon-vs-solo (padrão: a primeira do alvo)",
    "  --levels <n,n,...>         Níveis do solo-location (alternativa a --level)",
    "  --profiles <p,p,...>       Perfis do solo-location (alternativa a --profile) ou da economy:",
    `                             ${economyProfileIds.join(", ")} (padrão: todos)`,
    "  --potions <n>              Poções reservadas por personagem e expedição (padrão 0); a dungeon reserva 3 × n",
    "                             Vale para dungeon-vs-solo e solo-location",
    "  --potion-threshold <1-100> Limiar de vida da poção, em % (padrão da regra; só regras com cura em combate)",
    "  --level <n>                Nível dos personagens (padrão 6 na dungeon, 10 na matriz PvP e no solo-location)",
    "  --hours <n>                Horas por atividade; na progressão solo, horas totais (padrão 12)",
    "  --session-minutes <n>      Duração de cada expedição na progressão solo (padrão 60)",
    `  --profile <perfil>         ${buildProfiles.join(", ")} (padrão reference)`,
    "  --variant <1|2|3>          Quarta ativa e par de passivas dos perfis planejados (padrão 1)",
    "                             Nas atividades, --runs vale por par ordenado (padrão 20) ou por",
    "                             monstro e nível nos encontros isolados (padrão 100; 0 omite)",
    "  -h, --help                 Mostrar esta ajuda",
    "",
    "Alvos de simulação",
    ...simulationTargets.map((target) => [
      `  ${target.id}: ${target.description}`,
      `    solo ${locationIds(target, "solo").join(", ")} · dungeon ${locationIds(target, "dungeon").join(", ")}`,
    ].join("\n")),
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
        balance: { type: "string" },
        level: { type: "string" },
        hours: { type: "string" },
        "session-minutes": { type: "string", default: "60" },
        target: { type: "string" },
        location: { type: "string" },
        dungeon: { type: "string" },
        levels: { type: "string" },
        profile: { type: "string" },
        profiles: { type: "string" },
        variant: { type: "string", default: "1" },
        potions: { type: "string" },
        "potion-threshold": { type: "string" },
        days: { type: "string" },
        parts: { type: "string" },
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
    if (values.balance !== undefined) {
      if (values.balance !== "d351" && values.balance !== "recalibrated") throw new RangeError("--balance aceita d351 ou recalibrated");
      if (values.activity !== "pvp-matrix" && values.activity !== "ranked-population"
        && !(values.activity === "waves" && values.location !== undefined)) {
        throw new RangeError("--balance exige waves com --location, pvp-matrix ou ranked-population");
      }
    }
    const beforeBalance = values.balance === "d351";
    const ranked = beforeBalance ? unifiedRankedArena : rebalancedRankedArena;
    const training = beforeBalance ? unifiedArenaTraining : rebalancedArenaTraining;
    if (values.ranked && values.activity !== "pvp-matrix") throw new RangeError("--ranked exige --activity pvp-matrix");
    for (const flag of ["target", "location"] as const) {
      if (values[flag] !== undefined && !targetActivities.includes(values.activity ?? "") && !(flag === "location" && values.activity === "waves")) {
        throw new RangeError(`--${flag} exige --activity ${targetActivities.join(", ")}`);
      }
    }
    if (values.dungeon !== undefined && values.activity !== "dungeon-vs-solo") {
      throw new RangeError("--dungeon exige --activity dungeon-vs-solo");
    }
    if (values.levels !== undefined && values.activity !== "solo-location" && values.activity !== "waves") {
      throw new RangeError("--levels exige --activity solo-location ou waves");
    }
    if (values.profiles !== undefined && values.activity !== "solo-location" && values.activity !== "economy") {
      throw new RangeError("--profiles exige --activity solo-location ou economy");
    }
    if (values.parts !== undefined && values.activity !== "area-skills") throw new RangeError("--parts exige --activity area-skills");
    if (values.days !== undefined && values.activity !== "economy") throw new RangeError("--days exige --activity economy");
    for (const flag of ["potions", "potion-threshold"] as const) {
      if (values[flag] !== undefined && !potionActivities.includes(values.activity ?? "")) {
        throw new RangeError(`--${flag} exige --activity ${potionActivities.join(", ")}`);
      }
    }
    const potions = potionPolicy(values.potions, values["potion-threshold"]);
    if (values.levels !== undefined && values.level !== undefined) throw new RangeError("Use --level ou --levels, não ambos");
    if (values.profiles !== undefined && values.profile !== undefined) throw new RangeError("Use --profile ou --profiles, não ambos");
    if (values.activity !== undefined) {
      const activity = activities.find((id) => id === values.activity);
      if (activity === undefined) throw new RangeError(`--activity aceita ${activities.join(", ")}`);
      if (activity === "economy-reference") {
        const report = economyReference();
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.arbitrage.recipes) : serializeReport(report, "json"));
        return 0;
      }
      if (activity === "economy") {
        const days = positiveInteger(values.days ?? "7", "--days");
        if (days > 60) throw new RangeError("--days aceita até 60");
        const profiles = values.profiles === undefined ? undefined : parseList(values.profiles, "--profiles");
        const report = simulateEconomy({ baseSeed: values.seed, days, ...(profiles === undefined ? {} : { profiles }) });
        process.stdout.write(values.format === "csv"
          ? formatRowsCsv(report.profiles.flatMap(({ ledger }) => ledger)) : serializeReport(report, "json"));
        return 0;
      }
      if (activity === "ranked-population") {
        const report = simulateRankedPopulation(values.seed, ranked);
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.scenarios) : serializeReport(report, "json"));
        return 0;
      }
      if (activity === "area-skills") {
        const hours = positiveInteger(values.hours ?? activityDefaults["area-skills"].hours, "--hours");
        if (hours > 12) throw new RangeError("--hours aceita até 12 nas habilidades em área");
        const runs = positiveInteger(values.runs ?? activityDefaults["area-skills"].runs, "--runs");
        const report = simulateAreaSkills({
          baseSeed: values.seed, hours, runs,
          ...(values.parts === undefined ? {} : {
            parts: parseList(values.parts, "--parts").map((value) => {
              const part = areaSkillParts.find((id) => id === value);
              if (part === undefined) throw new RangeError(`--parts aceita ${areaSkillParts.join(", ")}`);
              return part;
            }),
          }),
        });
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.solo) : serializeReport(report, "json"));
        return 0;
      }
      if (activity === "waves") {
        const hours = positiveInteger(values.hours ?? activityDefaults.waves.hours, "--hours");
        if (hours > 168) throw new RangeError("--hours aceita até 168 nas ondas");
        const levels = parseList(values.levels ?? values.level ?? "1,5,10", "--levels").map((value) => positiveInteger(value, "--levels"));
        const recruitRuns = positiveInteger(values.runs ?? activityDefaults.waves.runs, "--runs");
        if (values.location === undefined) {
          const report = simulateWaveReport({ baseSeed: values.seed, hours, levels, recruitRuns });
          process.stdout.write(values.format === "csv" ? formatRowsCsv(report.rows) : serializeReport(report, "json"));
          return 0;
        }
        if (!pacedReportLocationIds.includes(values.location)) {
          throw new RangeError(`--location nas ondas aceita ${pacedReportLocationIds.join(", ")}`);
        }
        if (values.location === "fang-den") {
          if (hours > 12) throw new RangeError("--hours aceita até 12 na dungeon");
          const report = simulatePacedDungeon({ baseSeed: values.seed, hours, levels, beforeBalance });
          process.stdout.write(values.format === "csv"
            ? formatRowsCsv(report.results.flatMap(({ level, variants }) => variants.map(({ rooms: _, ...row }) => ({ level, ...row }))))
            : serializeReport(report, "json"));
          return 0;
        }
        const report = simulatePacedLocation(values.location, { baseSeed: values.seed, hours, levels, recruitRuns, beforeBalance });
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.summary) : serializeReport(report, "json"));
        return 0;
      }
      const fallback = activityDefaults[activity];
      const level = positiveInteger(values.level ?? fallback.level, "--level");
      const hours = positiveInteger(values.hours ?? fallback.hours, "--hours");
      const selectedBuild = buildOptions(values.profile ?? "reference", values.variant);
      const target = findSimulationTarget(values.target);
      const build: BuildOptions = { ...selectedBuild, ...(target.inventory === undefined ? {} : { inventory: target.inventory }) };
      if (activity === "dungeon-vs-solo") {
        if (hours > 12) throw new RangeError("--hours aceita até 12");
        const report = compareDungeonWithSolo({
          baseSeed: values.seed, level, hours, build,
          solo: resolveSoloActivity(target, values.location), dungeon: resolveDungeonActivity(target, values.dungeon),
          ...(potions === undefined ? {} : { potions }),
        });
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.compositions) : serializeReport(report, "json"));
        return 0;
      }
      if (activity === "solo-career") {
        if (hours > 168) throw new RangeError("--hours aceita até 168 na progressão solo");
        const sessionMinutes = positiveInteger(values["session-minutes"], "--session-minutes");
        if (sessionMinutes > 720) throw new RangeError("--session-minutes aceita até 720");
        const encounterRuns = values.runs === "0" ? 0 : positiveInteger(values.runs ?? fallback.runs, "--runs");
        const report = compareSoloCareers({
          baseSeed: values.seed, hours, sessionMinutes, encounterRuns, ...build, definition: resolveSoloActivity(target, values.location),
        });
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.careers) : serializeReport(report, "json"));
        return 0;
      }
      if (activity === "solo-location") {
        if (hours > 168) throw new RangeError("--hours aceita até 168 no solo-location");
        const levels = values.levels === undefined ? [level] : parseList(values.levels, "--levels").map((value) => positiveInteger(value, "--levels"));
        const profiles = values.profiles === undefined
          ? [build.profile] : parseList(values.profiles, "--profiles").map((value) => buildOptions(value, values.variant).profile);
        const report = simulateLocationReport({
          baseSeed: values.seed, hours, levels, profiles, variant: build.variant, target,
          ...(values.location === undefined ? {} : { locationId: values.location }),
          ...(potions === undefined ? {} : { potions }),
        });
        process.stdout.write(values.format === "csv" ? formatRowsCsv(report.rows) : serializeReport(report, "json"));
        return 0;
      }
      if (level > 100) throw new RangeError("--level aceita até 100 na matriz PvP");
      const runs = positiveInteger(values.runs ?? fallback.runs, "--runs");
      const report = simulatePvpMatrix({
        baseSeed: values.seed, level, runs, ...build, inventory: currentContent.inventory,
      }, values.ranked ? ranked : training);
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

/** Reserva e limiar das poções; sem as duas opções, o relatório segue sem poções. */
function potionPolicy(reserve: string | undefined, threshold: string | undefined): PotionPolicy | undefined {
  if (reserve === undefined && threshold === undefined) return undefined;
  if (reserve !== undefined && !/^(0|[1-9][0-9]{0,5})$/.test(reserve)) {
    throw new RangeError("--potions exige um inteiro decimal de 0 a 999999");
  }
  const percent = threshold === undefined ? undefined : positiveInteger(threshold, "--potion-threshold");
  if (percent !== undefined && percent > 100) throw new RangeError("--potion-threshold aceita de 1 a 100");
  return { reserve: BigInt(reserve ?? "0"), ...(percent === undefined ? {} : { thresholdBps: percent * 100 }) };
}

/** Lista separada por vírgulas, sem itens vazios nem repetidos. */
function parseList(value: string, flag: string): string[] {
  const items = value.split(",").map((item) => item.trim());
  if (items.some((item) => item === "") || new Set(items).size !== items.length) {
    throw new RangeError(`${flag} exige itens separados por vírgula, sem vazios nem repetidos`);
  }
  return items;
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
