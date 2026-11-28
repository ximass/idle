import { expect, test } from "vitest";
import {
  greenFields,
  verticalSliceActivityRules,
  verticalSliceContent,
  verticalSliceRules,
} from "../packages/game-content/src/index.js";
import {
  advancePveActivity,
  type PveActivityDefinition,
  simulate,
  startPveActivity,
} from "../packages/game-engine/src/index.js";
import type { PveEncounterRecord } from "../packages/game-types/src/index.js";

const definition: PveActivityDefinition = {
  rules: verticalSliceActivityRules,
  location: greenFields,
  combatRules: verticalSliceRules,
  content: verticalSliceContent,
};
const noPoints = { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 };

function start() {
  return startPveActivity({
    seed: "b".repeat(64),
    reserved: [],
    character: {
      id: "018f0000-0000-7000-8000-000000000001", classId: "warrior", level: 1, experience: 0n,
      allocated: noPoints, modifiers: [], weaponId: "training-sword", resources: null,
    },
  }, definition);
}

test("o último encontro do lote reproduz o mesmo resultado com trace", () => {
  const batch = advancePveActivity(start(), definition, { untilMs: 15 * 60_000, closing: false, reserved: [] });
  const record = batch.lastEncounter;
  expect(record).not.toBeNull();
  if (record === null) return;
  expect(record.startedAtMs).toBeLessThan(15 * 60_000);

  const replay = simulate(record.input, verticalSliceRules, verticalSliceContent, { trace: true });
  expect(replay.status).toBe("completed");
  if (replay.status !== "completed") return;
  expect(replay.durationMs).toBe(record.durationMs);
  const outcome = replay.outcome.kind === "draw" ? "draw" : replay.outcome.winner === "players" ? "victory" : "defeat";
  expect(outcome).toBe(record.outcome);
  expect(replay.trace?.length).toBeGreaterThan(0);
  // A gravação não altera o andamento da atividade.
  expect(JSON.parse(JSON.stringify(record.input))).toEqual(record.input);
});

test("um lote curto sem encontro concluído não registra replay", () => {
  const batch = advancePveActivity(start(), definition, { untilMs: 1_000, closing: false, reserved: [] });
  expect(batch.lastEncounter).toBeNull();
});

function segmented(stepMs: number, horizonMs: number) {
  let checkpoint: unknown = start();
  let last: PveEncounterRecord | null = null;
  let crossed = 0;
  for (let cutMs = stepMs; cutMs <= horizonMs; cutMs += stepMs) {
    const batch = advancePveActivity(checkpoint, definition, { untilMs: cutMs, closing: false, reserved: [] });
    const finished = batch.totals.victories + batch.totals.defeats + batch.totals.draws;
    // Todo combate concluído no lote deixa registro, inclusive o retomado da fase de luta.
    if (finished > 0) expect(batch.lastEncounter).not.toBeNull();
    if (batch.lastEncounter !== null) {
      if (batch.lastEncounter.startedAtMs < cutMs - stepMs) crossed += 1;
      last = batch.lastEncounter;
    }
    checkpoint = batch.checkpoint;
  }
  return { last, crossed };
}

test("cortes que dividem o combate geram o mesmo último encontro da execução contínua", () => {
  const horizonMs = 15 * 60_000;
  const continuous = advancePveActivity(start(), definition, { untilMs: horizonMs, closing: false, reserved: [] });
  expect(continuous.lastEncounter).not.toBeNull();

  let crossedTotal = 0;
  for (const stepMs of [3_000, 7_001, 13_337, 60_000]) {
    const { last, crossed } = segmented(stepMs, horizonMs);
    expect(last).toEqual(continuous.lastEncounter);
    crossedTotal += crossed;
  }
  // O cenário precisa incluir ao menos um combate que começou em um lote e terminou em outro.
  expect(crossedTotal).toBeGreaterThan(0);
});

test("o registro de um combate retomado reproduz o resultado com trace", () => {
  let checkpoint: unknown = start();
  for (let cutMs = 5_000; cutMs <= 15 * 60_000; cutMs += 5_000) {
    const batch = advancePveActivity(checkpoint, definition, { untilMs: cutMs, closing: false, reserved: [] });
    checkpoint = batch.checkpoint;
    const record = batch.lastEncounter;
    if (record === null || record.startedAtMs >= cutMs - 5_000) continue;
    const replay = simulate(record.input, verticalSliceRules, verticalSliceContent, { trace: true });
    expect(replay.status).toBe("completed");
    if (replay.status !== "completed") return;
    expect(replay.durationMs).toBe(record.durationMs);
    return;
  }
  throw new Error("Nenhum combate atravessou o corte de lote.");
});
