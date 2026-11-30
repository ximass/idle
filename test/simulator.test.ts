import { describe, expect, test, vi } from "vitest";
import { compareDungeonWithSolo, deriveActivitySeed } from "../apps/simulator/src/activity.js";
import { calibrationScenarioIds } from "../apps/simulator/src/calibration.js";
import { main } from "../apps/simulator/src/cli.js";
import { deriveTrialSeed, runExperiment, runTrial } from "../apps/simulator/src/experiment.js";
import { availableVersions, createScenario, scenarioIds } from "../apps/simulator/src/scenarios.js";

const baseSeed = "m1-simulator";

describe("experimentos do simulador", () => {
  test("reproduz sementes e resultados por cenário e índice em qualquer ordem", () => {
    const scenario = createScenario("pvp-trio");
    const indices = [0, 1, 42];
    const forward = indices.map((index) => runTrial(scenario, baseSeed, index, true));
    const backwards = indices.toReversed().map((index) => runTrial(scenario, baseSeed, index, true));
    expect(backwards.toReversed()).toEqual(forward);
    expect(forward.map(({ referenceSide }) => referenceSide)).toEqual([
      "attackers", "defenders", "attackers",
    ]);
    expect(new Set(forward.map(({ seed }) => seed)).size).toBe(3);
    expect(deriveTrialSeed(baseSeed, "pve-solo", 0)).toBe("20e14dba50db316ffca4be4469365a5c");
    expect(deriveTrialSeed(baseSeed, "pve-solo", 0)).not.toBe(deriveTrialSeed(baseSeed, "pve-trio", 0));
    expect(deriveTrialSeed("another-seed", "pve-solo", 0)).not.toBe(
      deriveTrialSeed(baseSeed, "pve-solo", 0),
    );
  });

  test.each(scenarioIds)("executa %s com todas as versões disponíveis", (id) => {
    for (const versions of availableVersions) {
      const report = runExperiment(createScenario(id, versions), { baseSeed, runs: 2, trace: true });
      expect(report.configuration.versions).toEqual(versions);
      expect(report.outcomes).toMatchObject({ completed: 2, failed: 0 });
      expect(report.traces).toHaveLength(2);
      expect(report.duration.samples).toBe(2);
      expect(report.teams.reference.dps).toBeGreaterThan(0);
      expect(report.teams.reference.consumableCostPerRun).toBeNull();
    }
  });

  test("agrega métricas por equipe e mantém os resultados com trace opcional", () => {
    const scenario = createScenario("pve-trio", { contentVersion: "0.1.0-experimental.2" });
    const withoutTrace = runExperiment(scenario, { baseSeed, runs: 1, trace: false });
    const withTrace = runExperiment(scenario, { baseSeed, runs: 1, trace: true });
    expect(withTrace.traces?.[0]?.events.length).toBeGreaterThan(0);
    expect(withoutTrace.traces).toBeNull();
    expect(withTrace).toEqual({
      ...withoutTrace,
      configuration: { ...withoutTrace.configuration, trace: true },
      traces: withTrace.traces,
    });
    const { result } = runTrial(scenario, baseSeed, 0, false);
    if (result.status !== "completed") throw new Error(result.message);
    const playerMetrics = result.metrics.combatants.filter(({ combatantId }) => combatantId !== "fixture-wolf");
    const damage = playerMetrics.reduce((sum, actor) => sum + Number(actor.damageDealt), 0);
    const healing = playerMetrics.reduce((sum, actor) => sum + Number(actor.healingDone), 0);
    const mana = playerMetrics.reduce((sum, actor) => sum + Number(actor.manaSpent), 0);
    const elapsedSeconds = result.durationMs / 1_000;
    expect(withoutTrace.teams.reference).toMatchObject({
      dps: damage / elapsedSeconds,
      hps: healing / elapsedSeconds,
      manaSpentPerRun: mana,
    });
    expect(withoutTrace.teams.opponent.controlledMsPerRun).toBe(1_734);
    expect(withoutTrace.teams.opponent.controlledShare).toBe(1_734 / result.durationMs);
    expect(withoutTrace.timeToKill.reference).toMatchObject({ samples: 1, meanMs: result.durationMs });
    expect(withoutTrace.timeToKill.opponent.p50Ms).toBeNull();
  });

  test("empates valem meio ponto e não contam no tempo de eliminação", () => {
    const scenario = createScenario("pve-solo");
    const report = runExperiment(
      { ...scenario, input: { ...scenario.input, maxDurationMs: 1 } },
      { baseSeed, runs: 100, trace: false },
    );
    expect(report.outcomes).toMatchObject({
      completed: 100, failed: 0, wins: 0, losses: 0, draws: 100, drawRate: 1,
      timeoutDraws: 100, mutualEliminationDraws: 0,
      expectedScore: { value: 0.5, interval: { confidence: 0.95 } },
    });
    expect(report.outcomes.expectedScore.interval.lower).toBeCloseTo(0.36419, 4);
    expect(report.outcomes.expectedScore.interval.upper).toBeCloseTo(0.63581, 4);
    expect(report.duration).toEqual({ samples: 100, meanMs: 1, p50Ms: 1, p90Ms: 1, p95Ms: 1 });
    expect(report.timeToKill.reference.samples).toBe(0);
    expect(report.timeToKill.opponent.samples).toBe(0);
  });

  test("classifica eliminação simultânea separadamente do prazo", () => {
    const scenario = createScenario("warrior-vitality-vs-strength");
    if ("mode" in scenario.input) throw new Error("Esperado duelo diagnóstico.");
    const { attacker, defender } = scenario.input;
    const report = runExperiment(
      {
        ...scenario,
        input: {
          ...scenario.input,
          attacker: { ...attacker, resources: { hp: 1, mp: 0 } },
          defender: { ...defender, resources: { hp: 1, mp: 0 } },
        },
        rules: {
          ...scenario.rules,
          hit: { baseChanceBps: 10_000, minChanceBps: 10_000, maxChanceBps: 10_000 },
        },
      },
      { baseSeed, runs: 2, trace: false },
    );
    expect(report.outcomes).toMatchObject({ completed: 2, draws: 2, timeoutDraws: 0, mutualEliminationDraws: 2 });
  });

  test("falhas técnicas ficam fora de resultados, duração e métricas", () => {
    const scenario = createScenario("diagnostic-duel");
    const report = runExperiment(
      {
        ...scenario,
        input: { ...scenario.input, versions: { ...scenario.input.versions, engineVersion: "unknown" } },
      },
      { baseSeed, runs: 2, trace: true },
    );
    expect(report.outcomes).toMatchObject({
      completed: 0, failed: 2, wins: 0, losses: 0, draws: 0, winRate: null,
      expectedScore: { value: null, interval: { lower: null, upper: null } },
    });
    expect(report.technicalFailures).toMatchObject(
      [0, 1].map((index) => ({
        index,
        seed: deriveTrialSeed(baseSeed, scenario.id, index),
        reason: "incompatible-versions",
      })),
    );
    expect(report.duration.samples).toBe(0);
    expect(report.teams.reference.dps).toBeNull();
    expect(report.traces).toEqual([]);
  });
});

describe("fixtures de calibração", () => {
  test("aplica a nova curva de HP às fixtures do simulador e preserva a vida inicial proporcional", () => {
    const historical = createScenario("pve-trio", { contentVersion: "0.1.0-experimental.2" }).input;
    const balanced = createScenario("pve-trio").input;
    if (!("mode" in historical) || historical.mode !== "pve-trio" ||
        !("mode" in balanced) || balanced.mode !== "pve-trio") {
      throw new Error("Esperados trios PvE.");
    }
    expect(historical.players[0].secondaryStats.maxHp).toBe(244);
    expect(historical.players[0].resources.hp).toBe(150);
    expect(balanced.players[0].secondaryStats.maxHp).toBe(208);
    expect(balanced.players[0].resources.hp).toBe(128);
    expect(balanced.players.slice(1)).toEqual(historical.players.slice(1));
    expect(balanced.enemies).toEqual(historical.enemies);
  });

  test.each(calibrationScenarioIds)("executa %s com builds válidas", (id) => {
    const report = runExperiment(createScenario(id), { baseSeed, runs: 2, trace: false });
    expect(report.outcomes).toMatchObject({ completed: 2, failed: 0 });
    expect(report.configuration.versions.engineVersion).toBe("0.1.0-experimental.4");
  });

  test("concentra os 58 pontos livres em atributos diferentes do mesmo Guerreiro", () => {
    const { input } = createScenario("warrior-vitality-vs-strength");
    if ("mode" in input) throw new Error("Esperado duelo diagnóstico.");
    const { attacker, defender } = input;
    expect(attacker.level).toBe(30);
    expect(attacker.build).toEqual(defender.build);
    expect(attacker.primaryStats).toEqual({
      ...defender.primaryStats,
      vitality: defender.primaryStats.vitality + 58,
      strength: defender.primaryStats.strength - 58,
    });
    expect(attacker.resources.hp).toBe(attacker.secondaryStats.maxHp);
  });

  test("mantém as builds de sustentação ao retirar somente Heal e Renewal", () => {
    const withHealing = createScenario("pvp-sustain-mirror").input;
    const withoutHealing = createScenario("pvp-sustain-no-healing").input;
    if (!("mode" in withHealing) || withHealing.mode !== "pvp-trio") {
      throw new Error("Esperado trio PvP.");
    }
    const withoutHealingActions = ({ build, ...actor }: (typeof withHealing.attackers)[number]) => ({
      ...actor,
      build: {
        ...build,
        actions: build.actions.filter(({ skillId }) => skillId !== "heal" && skillId !== "renewal"),
      },
    });
    expect(withoutHealing).toEqual({
      ...withHealing,
      attackers: withHealing.attackers.map(withoutHealingActions),
      defenders: withHealing.defenders.map(withoutHealingActions),
    });
  });

  test("aplica a mesma distribuição de referência aos trios com diferença de nível", () => {
    const mirror = createScenario("pvp-reference-mirror").input;
    const gap = createScenario("pvp-level-gap-5").input;
    if (!("mode" in mirror) || mirror.mode !== "pvp-trio" || !("mode" in gap) || gap.mode !== "pvp-trio") {
      throw new Error("Esperados trios PvP.");
    }
    expect(gap.attackers).toEqual(mirror.attackers);
    expect(gap.defenders.map(({ level }) => level)).toEqual([25, 25, 25]);
    expect(gap.defenders.map(({ build }) => build)).toEqual(mirror.defenders.map(({ build }) => build));
    expect(gap.defenders.map(({ primaryStats }) => primaryStats)).not.toEqual(
      mirror.defenders.map(({ primaryStats }) => primaryStats),
    );
  });

  test("rejeita uma versão sem habilidades para a calibração", () => {
    expect(() => createScenario("pvp-reference-mirror", { engineVersion: "0.1.0-experimental.3" }))
      .toThrow("exigem a versão com habilidades");
  });
});

describe("comparação de atividades", () => {
  test("compara a dungeon com expedições solo por personagem-hora de forma reproduzível", () => {
    const options = { baseSeed: "m3-dungeon", level: 6, hours: 1 };
    const report = compareDungeonWithSolo(options);
    expect(report.compositions).toHaveLength(20);
    expect(new Set(report.compositions.map(({ composition }) => composition)).size).toBe(20);
    expect(report.solo.map(({ classId }) => classId)).toEqual(["warrior", "archer", "mage", "rogue", "cleric", "paladin"]);
    expect(report.configuration).toMatchObject({
      kind: "dungeon-vs-solo", seedDerivation: "simulator-activity-seed-v1", level: 6, hours: 1,
      dungeon: { location: "fang-den", activityVersion: "pve-dungeon-0.1.0-experimental.1" },
      solo: { location: "green-fields", activityVersion: "pve-activity-0.1.0-experimental.6" },
    });
    for (const entry of report.compositions) {
      expect(entry.goldPerHour).toBeGreaterThan(0);
      expect(entry.goldRatio).toBeCloseTo(entry.goldPerHour / entry.soloGoldPerHour, 1);
    }
    expect(report.summary.clearsPerHour).toBeGreaterThan(0);
    expect(compareDungeonWithSolo(options)).toEqual(report);
    expect(deriveActivitySeed("m3-dungeon", "fang-den", "warrior/archer/mage"))
      .not.toBe(deriveActivitySeed("m3-dungeon", "fang-den", "warrior/archer/rogue"));
  }, 20_000);

  test("o CLI rejeita atividade desconhecida e prazo acima de 12 horas", () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    try {
      expect(main(["--activity", "arena"])).toBe(1);
      expect(main(["--activity", "dungeon-vs-solo", "--hours", "13"])).toBe(1);
      expect(stderr.mock.calls.map(([message]) => String(message)).join("")).toMatch(/--activity aceita[\s\S]*--hours aceita até 12/);
    } finally {
      stderr.mockRestore();
    }
  });
});
