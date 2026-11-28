import { describe, expect, test } from "vitest";
import { availableVersions, createScenario, scenarioIds } from "../apps/simulator/src/scenarios.js";
import {
  experimentalContent,
  experimentalPveSolo,
  experimentalRules,
} from "../packages/game-content/src/index.js";
import {
  advanceCombat,
  resumeCombat,
  simulate,
  simulateDiagnosticDuel,
} from "../packages/game-engine/src/index.js";
import type {
  CombatAdvanceInput,
  CombatAdvanceResult,
  CombatCheckpoint,
  CombatTraceEvent,
  PveSoloInput,
} from "../packages/game-types/src/index.js";

function inProgress(result: CombatAdvanceResult) {
  if (result.status !== "in-progress") {
    throw new Error(`Esperado checkpoint, recebido ${JSON.stringify(result)}`);
  }
  return result;
}

function completed(result: CombatAdvanceResult) {
  if (result.status !== "completed") {
    throw new Error(`Esperado resultado de combate, recebido ${JSON.stringify(result)}`);
  }
  return result;
}

function roundTrip(checkpoint: CombatCheckpoint): unknown {
  return JSON.parse(JSON.stringify(checkpoint));
}

const configurations = availableVersions.flatMap((versions) =>
  scenarioIds.map((id) => ({ id, content: versions.contentVersion, versions })),
);

describe("checkpoint de combate", () => {
  test("mantém checkpoints históricos compatíveis com o catálogo que os criou", () => {
    const historical = createScenario("pve-trio", { contentVersion: "0.1.0-experimental.2" });
    const balanced = createScenario("pve-trio");
    if (!("mode" in historical.input)) throw new Error("Esperado trio PvE.");
    const { checkpoint } = inProgress(
      advanceCombat(historical.input, historical.rules, historical.content, 2_000),
    );
    expect(resumeCombat(roundTrip(checkpoint), balanced.rules, balanced.content)).toMatchObject({
      status: "technical-failure", reason: "incompatible-versions",
    });
    expect(resumeCombat(roundTrip(checkpoint), historical.rules, historical.content)).toEqual(
      simulate(historical.input, historical.rules, historical.content),
    );
  });

  test.each(configurations)(
    "reproduz $id com conteúdo $content após cortes e JSON",
    ({ id, versions }) => {
      const scenario = createScenario(id, versions);
      const { rules, content } = scenario;
      const options = { trace: true, measureControl: true };
      const input: CombatAdvanceInput =
        "mode" in scenario.input ? scenario.input : { ...scenario.input, mode: "diagnostic-duel" };
      const full = completed(
        input.mode === "diagnostic-duel"
          ? simulateDiagnosticDuel(input, rules, content, options)
          : simulate(input, rules, content, options),
      );
      const cuts = [
        ...new Set([
          1,
          103,
          Math.floor(full.durationMs / 2),
          ...(full.trace ?? []).flatMap(({ atMs }) => [atMs - 1, atMs, atMs + 1]),
        ]),
      ]
        .filter((atMs) => atMs > 0 && atMs < full.durationMs)
        .sort((left, right) => left - right);

      let segment = inProgress(advanceCombat(input, rules, content, 0, options));
      const trace: CombatTraceEvent[] = [];
      for (const cut of cuts) {
        const previousCut = segment.checkpoint.timeline.nowMs;
        segment = inProgress(
          resumeCombat(roundTrip(segment.checkpoint), rules, content, cut, options),
        );
        expect(segment.checkpoint.timeline.nowMs).toBe(cut);
        expect(segment.checkpoint.timeline.eventsAtCurrentMs).toBe(0);
        for (const event of segment.trace ?? []) {
          expect(event.atMs).toBeGreaterThanOrEqual(previousCut);
          expect(event.atMs).toBeLessThan(cut);
          trace.push(event);
        }
      }
      const final = completed(
        resumeCombat(roundTrip(segment.checkpoint), rules, content, undefined, options),
      );
      expect({ ...final, trace: [...trace, ...(final.trace ?? [])] }).toEqual(full);
      expect(advanceCombat(input, rules, content, Number.MAX_SAFE_INTEGER, options)).toEqual(full);
    },
  );

  test("preserva recursos reservados, resíduos e independência entre entradas e retomadas", () => {
    const input = structuredClone<PveSoloInput>({
      ...experimentalPveSolo,
      consumables: [{ itemId: "potion", quantity: 10n ** 40n + 1n }],
    });
    const { checkpoint } = inProgress(
      advanceCombat(input, experimentalRules, experimentalContent, 1_601),
    );
    expect(checkpoint.initialInput).toMatchObject({
      consumables: [{ itemId: "potion", quantity: "10000000000000000000000000000000000000001" }],
    });
    expect(checkpoint.combatants.some(({ manaResidue }) => manaResidue !== "0")).toBe(true);
    expect(checkpoint.combatants.some(({ damageResidues }) => damageResidues.length > 0)).toBe(
      true,
    );
    const encoded = JSON.stringify(checkpoint);
    const baseline = simulate(input, experimentalRules, experimentalContent);

    Object.assign(input.players[0].resources, { hp: 1 });
    Object.assign(input.consumables[0] ?? {}, { quantity: 0n });
    expect(JSON.stringify(checkpoint)).toBe(encoded);
    const sameCut = inProgress(
      resumeCombat(checkpoint, experimentalRules, experimentalContent, 1_601, { trace: true }),
    );
    expect(sameCut.trace).toEqual([]);
    expect(sameCut.checkpoint).toEqual(checkpoint);
    expect(sameCut.checkpoint.initialInput).not.toBe(checkpoint.initialInput);
    expect(sameCut.checkpoint.timeline).not.toBe(checkpoint.timeline);
    const replay = resumeCombat(checkpoint, experimentalRules, experimentalContent);
    expect(replay).toEqual(baseline);
    expect(resumeCombat(roundTrip(checkpoint), experimentalRules, experimentalContent)).toEqual(
      replay,
    );
    expect(JSON.stringify(checkpoint)).toBe(encoded);
  });

  test("alterna trace por segmento e preserva as métricas de controle", () => {
    const { input: raw, rules, content } = createScenario("pve-trio");
    if (!("mode" in raw)) throw new Error("Esperado trio PvE.");
    const options = { measureControl: true };
    const cut = 4_000;
    const baseline = completed(simulate(raw, rules, content, options));
    const full = completed(simulate(raw, rules, content, { ...options, trace: true }));
    const traced = inProgress(advanceCombat(raw, rules, content, cut, { ...options, trace: true }));
    const untraced = inProgress(advanceCombat(raw, rules, content, cut, options));
    expect(traced.checkpoint).toEqual(untraced.checkpoint);
    expect(traced.checkpoint.combatants.some(({ metrics }) => metrics.controlledMs > 0)).toBe(true);
    expect(resumeCombat(roundTrip(traced.checkpoint), rules, content)).toEqual(baseline);
    expect(
      resumeCombat(roundTrip(untraced.checkpoint), rules, content, undefined, { trace: true }),
    ).toEqual({
      ...baseline,
      trace: full.trace?.filter(({ atMs }) => atMs >= cut),
    });
  });

  test("resolve mortes simultâneas no segmento seguinte ao corte exato", () => {
    const [mage] = experimentalPveSolo.players;
    const first = { ...mage, resources: { hp: 1, mp: 0 } };
    const rules = {
      ...experimentalRules,
      hit: { baseChanceBps: 10_000, minChanceBps: 10_000, maxChanceBps: 10_000 },
    };
    const input: CombatAdvanceInput = {
      mode: "diagnostic-duel",
      attacker: first,
      defender: { ...first, id: "other-mage" },
      versions: rules.versions,
      seed: "simultaneous-cut",
      maxDurationMs: 10_000,
    };
    const baseline = completed(
      simulateDiagnosticDuel(input, rules, experimentalContent, { trace: true }),
    );
    const segment = inProgress(
      advanceCombat(input, rules, experimentalContent, baseline.durationMs, { trace: true }),
    );
    expect(segment.trace).toEqual([]);
    expect(segment.checkpoint.timeline.pending).toHaveLength(2);
    expect(
      segment.checkpoint.timeline.pending.every(({ atMs }) => atMs === baseline.durationMs),
    ).toBe(true);
    const resumed = resumeCombat(
      roundTrip(segment.checkpoint),
      rules,
      experimentalContent,
      undefined,
      { trace: true },
    );
    expect(resumed).toEqual(baseline);
    expect(baseline.outcome).toEqual({ kind: "draw" });
  });

  test("distingue início encerrado e prazo sem eventos", () => {
    const [mage] = experimentalPveSolo.players;
    const terminal: PveSoloInput = {
      ...experimentalPveSolo,
      players: [{ ...mage, resources: { hp: 0, mp: 30 } }],
    };
    expect(advanceCombat(terminal, experimentalRules, experimentalContent, 0)).toMatchObject({
      status: "completed",
      durationMs: 0,
      outcome: { kind: "victory", winner: "enemies" },
    });
    const timeout = { ...experimentalPveSolo, maxDurationMs: 100 };
    const { checkpoint } = inProgress(
      advanceCombat(timeout, experimentalRules, experimentalContent, 50),
    );
    expect(checkpoint.timeline.pending).toEqual([]);
    expect(resumeCombat(checkpoint, experimentalRules, experimentalContent, 500)).toEqual(
      simulate(timeout, experimentalRules, experimentalContent),
    );
  });

  test("mantém o limite total de eventos e permite repetir uma retomada que falhou", () => {
    const options = { eventLimits: { maxEvents: 1, maxEventsPerInstant: 1 } };
    const { checkpoint } = inProgress(
      advanceCombat(experimentalPveSolo, experimentalRules, experimentalContent, 2_000, options),
    );
    expect(checkpoint.timeline).toMatchObject({ limits: options.eventLimits, processedEvents: 1 });
    const baseline = simulate(experimentalPveSolo, experimentalRules, experimentalContent, options);
    expect(baseline).toMatchObject({ status: "technical-failure", reason: "event-limit" });
    expect(resumeCombat(checkpoint, experimentalRules, experimentalContent)).toEqual(baseline);
    expect(resumeCombat(roundTrip(checkpoint), experimentalRules, experimentalContent)).toEqual(
      baseline,
    );
  });

  test("rejeita versões incompatíveis no checkpoint ou no conteúdo injetado", () => {
    const { checkpoint } = inProgress(
      advanceCombat(experimentalPveSolo, experimentalRules, experimentalContent, 0),
    );
    const invalid = [
      { ...checkpoint, schemaVersion: 2 },
      { ...checkpoint, timeline: { ...checkpoint.timeline, schemaVersion: 2 } },
      { ...checkpoint, random: { ...checkpoint.random, algorithm: "unknown" } },
      ...Object.entries({
        engineVersion: "unknown",
        contentVersion: "unknown",
        schemaVersion: 2,
      }).map(([key, version]) => ({
        ...checkpoint,
        initialInput: {
          ...checkpoint.initialInput,
          versions: { ...checkpoint.initialInput.versions, [key]: version },
        },
      })),
    ];
    const failure = { status: "technical-failure", reason: "incompatible-versions" };
    for (const malformed of invalid) {
      expect(resumeCombat(malformed, experimentalRules, experimentalContent)).toMatchObject(
        failure,
      );
    }
    expect(
      resumeCombat(checkpoint, experimentalRules, {
        ...experimentalContent,
        contentVersion: "unknown",
      }),
    ).toMatchObject(failure);
  });

  test("rejeita forma irregular, relógio regressivo e dados inconsistentes", () => {
    const { checkpoint } = inProgress(
      advanceCombat(experimentalPveSolo, experimentalRules, experimentalContent, 1_601),
    );
    const [first] = checkpoint.combatants;
    const [event] = checkpoint.timeline.pending;
    if (first === undefined || event === undefined)
      throw new Error("Esperado combate com evento pendente.");
    const invalid = [
      null,
      { ...checkpoint, initialInput: { ...checkpoint.initialInput, players: [{}] } },
      { ...checkpoint, timeline: { ...checkpoint.timeline, eventsAtCurrentMs: 1 } },
      {
        ...checkpoint,
        timeline: {
          ...checkpoint.timeline,
          pending: [
            { ...event, payload: { kind: "action", actorId: "unknown" } },
            ...checkpoint.timeline.pending.slice(1),
          ],
        },
      },
      {
        ...checkpoint,
        combatants: [{ ...first, hp: Number.MAX_SAFE_INTEGER }, ...checkpoint.combatants.slice(1)],
      },
      {
        ...checkpoint,
        combatants: [{ ...first, manaResidue: "01" }, ...checkpoint.combatants.slice(1)],
      },
      {
        ...checkpoint,
        combatants: [{ ...first, manaResidue: "10000000" }, ...checkpoint.combatants.slice(1)],
      },
    ];
    const failure = { status: "technical-failure", reason: "invalid-input" };
    for (const malformed of invalid) {
      expect(resumeCombat(malformed, experimentalRules, experimentalContent)).toMatchObject(
        failure,
      );
    }
    expect(resumeCombat(checkpoint, experimentalRules, experimentalContent, 1_600)).toMatchObject(
      failure,
    );
    expect(
      advanceCombat(experimentalPveSolo, experimentalRules, experimentalContent, -1),
    ).toMatchObject(failure);
  });
});
