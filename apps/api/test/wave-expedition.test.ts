import { encounterScene, type EncounterScene, type ReplayCombatant } from "@medieval-rpg/contracts";
import { classGearContent, greenFieldsGear, waveCombatRules, waveExpeditionRules } from "@medieval-rpg/game-content";
import { simulate } from "@medieval-rpg/game-engine";
import type { PveActivityCharacter, PveSoloInput } from "@medieval-rpg/game-types";
import { describe, expect, test } from "vitest";
import { advanceRunner, type EncounterRecord, indexRunners, type SoloActivityRunner } from "../src/activities/activity-runner.js";
import { productionRunners } from "../src/activities/production-runners.js";
import { InvalidEncounterInputError, readEncounterInput } from "../src/activities/pve-encounter-input.js";
import {
  autoPotionExpeditionRunners, createPveRunner, greenFieldsWaveRunner, historicalPacedRunners, pacedExpeditionRunners, publicTrace,
} from "../src/activities/pve-runner.js";

// D-346: expedição solo em ondas vista pela API (executor, projeção da cena e liquidação segmentada).

const potion = waveExpeditionRules.normal.potion.itemId;
const approachMs = waveExpeditionRules.normal.waves?.approachMs ?? Number.NaN;

const warrior: PveActivityCharacter = {
  id: "hero", classId: "warrior", level: 1, experience: 0n,
  allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 }, modifiers: [],
  weaponId: "training-sword", skillLoadout: { actions: [], passives: [] }, resources: null,
};
const mage: PveActivityCharacter = {
  ...warrior, classId: "mage", level: 12, weaponId: "apprentice-staff",
  allocated: { strength: 0, intelligence: 10, vitality: 12, agility: 0, spirit: 0 },
  skillLoadout: {
    actions: ["blizzard", "fireball", "ice-prison"].map((skillId) => ({ skillId, rank: 1, condition: { kind: "always" as const } })),
    passives: [],
  },
};

/** Ritmo agressivo só para os testes: o recruta morre antes de todas as ondas surgirem. */
const aggressiveRunner = createPveRunner({
  rules: waveExpeditionRules.aggressive, location: greenFieldsGear, combatRules: waveCombatRules, content: classGearContent,
});

interface Expedition {
  readonly runner: SoloActivityRunner;
  readonly seed: string;
  readonly character: PveActivityCharacter;
}

const reserve = (quantity: bigint) => [{ itemId: potion, quantity }];
const startExpedition = ({ runner, seed, character }: Expedition, potions = 10n) =>
  JSON.parse(JSON.stringify(runner.start({ seed, reserved: reserve(potions), potionThresholdBps: 5_000, character }))) as unknown;

/** Liquida pelos cortes dados como o serviço: checkpoint em JSON, reserva restante e lote validado. */
function settle(expedition: Expedition, cuts: readonly number[], potions = 10n) {
  const { runner, seed } = expedition;
  let checkpoint = startExpedition(expedition, potions);
  let fromMs = 0;
  let available = potions;
  const total = {
    experience: 0n, gold: 0n, victories: 0, defeats: 0, loot: new Map<string, bigint>(), equipment: [] as string[],
    consumed: 0n, endedAtMs: undefined as number | undefined,
  };
  let lastEncounter: EncounterRecord | undefined;
  for (const toMs of cuts) {
    const batch = advanceRunner(runner, { checkpoint, seed, fromMs, toMs, closing: false, reserved: reserve(available) });
    if (!("experience" in batch) || "members" in batch || "profession" in batch) throw new Error("Esperado lote solo.");
    checkpoint = JSON.parse(JSON.stringify(batch.checkpoint));
    fromMs = toMs;
    total.experience += batch.experience;
    total.gold += batch.gold;
    total.victories += batch.totals?.victories ?? 0;
    total.defeats += batch.totals?.defeats ?? 0;
    for (const { itemId, quantity } of batch.loot) total.loot.set(itemId, (total.loot.get(itemId) ?? 0n) + quantity);
    total.equipment.push(...batch.equipmentGrants);
    for (const { quantity } of batch.consumed) {
      available -= quantity;
      total.consumed += quantity;
    }
    lastEncounter = batch.lastEncounter ?? lastEncounter;
    if (batch.endedAtMs !== undefined) {
      total.endedAtMs = batch.endedAtMs;
      break;
    }
  }
  return { total, checkpoint: checkpoint as { phase: Record<string, unknown> }, lastEncounter };
}

function fullTrace(input: PveSoloInput) {
  const result = simulate(input, waveCombatRules, classGearContent, { trace: true });
  if (result.status !== "completed") throw new Error(result.message);
  return { durationMs: result.durationMs, trace: result.trace ?? [] };
}

/** Primeiro trecho: entrada privada, início e trace completo, que serve de gabarito para os cortes ao vivo. */
function firstTrecho(expedition: Expedition) {
  const { checkpoint } = settle(expedition, [1_001 + waveExpeditionRules.normal.searchMs]);
  const { startedAtMs, combat } = checkpoint.phase as { startedAtMs: number; combat: { initialInput: unknown } };
  const input = readEncounterInput(combat.initialInput) as PveSoloInput;
  return { startedAtMs, input, ...fullTrace(input) };
}

function combatScene(expedition: Expedition, atMs: number, watching?: number): EncounterScene {
  const scene = expedition.runner.observe?.(startExpedition(expedition), atMs, reserve(10n), watching);
  if (scene?.phase !== "combat") throw new Error(`Esperado combate em ${atMs}.`);
  // O contrato não descarta nem recusa nada do que o servidor envia.
  expect(encounterScene.parse(scene.encounter)).toEqual(scene.encounter);
  return scene.encounter;
}

function referencedIds(scene: Pick<EncounterScene, "events" | "casts" | "barriers" | "afflictions">) {
  return [
    ...scene.events.flatMap((event) => event.kind === "knockout" ? [event.combatantId] : [event.sourceId, event.targetId]),
    ...(scene.casts ?? []).flatMap(({ sourceId, targetId }) => [sourceId, targetId]),
    ...(scene.barriers ?? []).flatMap(({ sourceId, targetId }) => [sourceId, targetId]),
    ...(scene.afflictions ?? []).map(({ targetId }) => targetId),
  ];
}

const enemyIds = (scene: { readonly combatants: readonly ReplayCombatant[] }) =>
  scene.combatants.filter(({ side }) => side === "enemy").map(({ id }) => id);

const horizon = 600_000;
const everyMs = (step: number, until = horizon) =>
  Array.from({ length: Math.ceil(until / step) }, (_, index) => Math.min(until, (index + 1) * step));

describe("executor das novas expedições em Campos Verdes", () => {
  const { runners, locations } = indexRunners(productionRunners);

  test("o executor .14 deixa de iniciar expedições e segue registrado com os anteriores", () => {
    expect(greenFieldsWaveRunner.id).toBe("pve-solo:green-fields:pve-activity-0.1.0-experimental.14-normal");
    expect(runners.get(greenFieldsWaveRunner.id)).toBe(greenFieldsWaveRunner);
    expect(locations.get("green-fields")).not.toBe(greenFieldsWaveRunner);
    expect(greenFieldsWaveRunner.versions.engineVersion).toBe("0.1.0-experimental.8");
    expect(productionRunners.filter(({ id }) => /-(cautious|normal|aggressive)$/.test(id)))
      .toEqual([greenFieldsWaveRunner, ...historicalPacedRunners.filter((runner) => runner.pace), ...pacedExpeditionRunners]);
    for (const previous of autoPotionExpeditionRunners) expect(runners.get(previous.id)).toBe(previous);
    const before = autoPotionExpeditionRunners.find(({ locationId }) => locationId === "green-fields");
    expect(greenFieldsWaveRunner.encounters).toEqual(before?.encounters);
    expect(greenFieldsWaveRunner.potionThresholdPercent).toBe(before?.potionThresholdPercent);
    expect(greenFieldsWaveRunner.continuous).toBe(true);
  });
});

describe("cena de um trecho de ondas", () => {
  test.each([
    ["guerreiro", { runner: greenFieldsWaveRunner, seed: "scene-1", character: warrior }],
    ["mago com habilidades em área", { runner: greenFieldsWaveRunner, seed: "scene-2", character: mage }],
  ])("%s: cada corte mostra só quem já surgiu, sem eventos nem ondas futuras", (_, expedition) => {
    const { startedAtMs, input, trace, durationMs } = firstTrecho(expedition);
    const instants = trace.flatMap((event) => event.kind === "presence" || event.kind === "knockout" ? [event.atMs] : []);
    const cuts = [...new Set(instants.flatMap((atMs) => [atMs - 1, atMs, atMs + 1]))]
      .filter((atMs) => atMs > 0 && atMs < durationMs);
    expect(cuts.length).toBeGreaterThan(10);
    // O mago precisa mesmo conjurar, para que os alvos das habilidades entrem na conferência.
    expect(trace.some((event) => event.kind === "skill" && event.actorId === "hero")).toBe(expedition.character === mage);
    let hidden = 0;
    for (const elapsed of cuts) {
      const scene = combatScene(expedition, startedAtMs + elapsed);
      expect(scene).toMatchObject({ encounterIndex: 0, startedAtMs, durationMs: elapsed });
      expect(scene.completed).toBeUndefined();
      const seen = trace.filter(({ atMs }) => atMs < elapsed);
      const presence = seen.flatMap((event) => event.kind === "presence" && event.change === "spawn" ? [{
        combatantId: event.combatantId, wave: event.wave, spawnAtMs: event.atMs, arriveAtMs: event.atMs + approachMs,
        ...seen.reduce((found, other) => other.kind === "presence" && other.change === "engage"
          && other.combatantId === event.combatantId ? { engageAtMs: other.atMs } : found, {}),
      }] : []);
      const spawned = presence.map(({ combatantId }) => combatantId);
      expect(scene.waves).toEqual({ total: 4, presence });
      expect(scene.combatants.map(({ id }) => id)).toEqual(["hero", ...spawned]);
      expect(enemyIds(scene).map((id) => scene.combatants.find((entry) => entry.id === id)?.monsterId))
        .toEqual(spawned.map((id) => input.enemies.find((enemy) => enemy.id === id)?.monsterId));
      const publicSoFar = publicTrace(seen);
      expect(scene.events).toEqual(publicSoFar.events);
      expect(scene.casts).toEqual(publicSoFar.casts);
      const listed = new Set(scene.combatants.map(({ id }) => id));
      expect(referencedIds(scene).filter((id) => !listed.has(id))).toEqual([]);
      // Nada da entrada privada: nem semente, nem plano, nem inimigos das próximas ondas.
      const sent = JSON.stringify(scene);
      expect(sent).not.toContain(expedition.seed);
      for (const key of ["seed", "intervalMs", "maxAlive", "consumables"]) expect(sent).not.toContain(`"${key}"`);
      for (const { id } of input.enemies) if (!spawned.includes(id)) {
        hidden += 1;
        expect(sent).not.toContain(id);
      }
    }
    expect(hidden).toBeGreaterThan(0);
  });

  test("o replay de um trecho vencido repete o fim ao vivo e lista todos os que surgiram", () => {
    const expedition = { runner: greenFieldsWaveRunner, seed: "scene-1", character: warrior };
    const { startedAtMs, input, durationMs } = firstTrecho(expedition);
    const { lastEncounter } = settle(expedition, [startedAtMs + durationMs + 1]);
    if (lastEncounter === undefined) throw new Error("Trecho não concluído.");
    expect(lastEncounter).toMatchObject({ encounterIndex: 0, outcome: "victory", durationMs });
    const replay = greenFieldsWaveRunner.replay?.(lastEncounter);
    if (replay === undefined) throw new Error("Executor sem replay.");
    expect(enemyIds(replay).toSorted()).toEqual(input.enemies.map(({ id }) => id));
    expect(replay.waves?.presence).toHaveLength(input.enemies.length);

    // Quem assistia ao trecho N recebe o fim dele, mesmo com N+1 já em combate.
    const finisher = combatScene(expedition, startedAtMs + durationMs + 500, 0);
    expect(finisher).toEqual({
      encounterIndex: 0, monsterId: lastEncounter.monsterId, startedAtMs, durationMs, completed: true, ...replay,
    });
    const next = combatScene(expedition, startedAtMs + durationMs + 500);
    expect(next).toMatchObject({ encounterIndex: 1, startedAtMs: startedAtMs + durationMs });
    expect(next.waves?.presence.map(({ wave }) => wave)).toEqual(next.waves?.presence.map(() => 0));

    // Antes do golpe final, o que se via ao vivo é um prefixo do replay.
    const live = combatScene(expedition, startedAtMs + Math.floor(durationMs / 2));
    expect(replay.events.slice(0, live.events.length)).toEqual(live.events);
    expect(replay.combatants.slice(0, live.combatants.length)).toEqual(live.combatants);
  });

  test("o replay de um trecho perdido não revela quem nunca surgiu", () => {
    for (let index = 0; index < 50; index += 1) {
      const expedition = { runner: aggressiveRunner, seed: `defeat-${index}`, character: warrior };
      const { total, lastEncounter } = settle(expedition, [horizon], 0n);
      if (lastEncounter?.outcome !== "defeat") continue;
      const input = readEncounterInput(lastEncounter.input) as PveSoloInput;
      const replay = aggressiveRunner.replay?.(lastEncounter);
      if (replay === undefined || enemyIds(replay).length === input.enemies.length) continue;
      expect(total.defeats).toBe(1);
      const spawned = fullTrace(input).trace.flatMap((event) =>
        event.kind === "presence" && event.change === "spawn" ? [event.combatantId] : []);
      expect(enemyIds(replay)).toEqual(spawned);
      expect(replay.waves?.presence.map(({ combatantId }) => combatantId)).toEqual(spawned);
      for (const { id } of input.enemies) if (!spawned.includes(id)) expect(JSON.stringify(replay)).not.toContain(id);
      return;
    }
    throw new Error("Nenhuma derrota com ondas por surgir.");
  });
});

describe("entrada gravada de um trecho", () => {
  const recorded = () => {
    const { lastEncounter } = settle({ runner: greenFieldsWaveRunner, seed: "input", character: warrior }, [200_000]);
    if (lastEncounter === undefined) throw new Error("Trecho não concluído.");
    return lastEncounter.input as unknown as Record<string, unknown> & { waves: Record<string, unknown>; players: unknown[] };
  };

  test("o plano de ondas sobrevive à gravação e à leitura", () => {
    const stored = recorded();
    const read = readEncounterInput(JSON.parse(JSON.stringify(stored))) as PveSoloInput;
    expect(read.waves).toEqual(stored.waves);
    expect({ ...read, consumables: read.consumables.map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() })) })
      .toEqual(stored);
  });

  test("recusa plano de ondas malformado, também nas salas do trio", () => {
    const stored = recorded();
    const { waves: plan, continuity: _continuity, ...rest } = stored;
    const player = stored.players[0];
    const trio = { ...rest, mode: "pve-trio", players: [player, player, player] };
    expect(() => readEncounterInput(trio)).not.toThrow();
    // D-349: as salas de dungeon também gravam o plano.
    expect(readEncounterInput({ ...trio, waves: plan })).toMatchObject({ mode: "pve-trio", waves: plan });
    const invalid = [
      { ...trio, waves: { ...plan, intervalMs: 0 } },
      { ...stored, waves: { ...plan, extra: 1 } },
      { ...stored, waves: { ...plan, intervalMs: 0 } },
      { ...stored, waves: { ...plan, approachMs: 1.5 } },
      { ...stored, waves: { ...plan, maxAlive: "4" } },
      { ...stored, waves: { ...plan, maxEngaged: undefined } },
      { ...stored, waves: { ...plan, waves: [] } },
      { ...stored, waves: { ...plan, waves: [[]] } },
      { ...stored, waves: { ...plan, waves: [[""]] } },
      { ...stored, waves: null },
    ];
    for (const value of invalid) expect(() => readEncounterInput(value)).toThrow(InvalidEncounterInputError);
  });
});

describe("liquidação de um trecho de ondas", () => {
  test.each([
    ["guerreiro", { runner: greenFieldsWaveRunner, seed: "settle-1", character: warrior }],
    ["mago", { runner: greenFieldsWaveRunner, seed: "settle-2", character: mage }],
  ])("%s: muitas liquidações no meio dos trechos pagam o mesmo que uma só", (_, expedition) => {
    const whole = settle(expedition, [horizon]);
    expect(whole.total.victories).toBeGreaterThan(5);
    expect(whole.total.gold).toBeGreaterThan(0n);
    for (const step of [500, 1_999, 7_777]) {
      const segmented = settle(expedition, everyMs(step));
      expect(segmented.total).toEqual(whole.total);
      expect(segmented.checkpoint).toEqual(whole.checkpoint);
      expect(segmented.lastEncounter).toEqual(whole.lastEncounter);
    }
  });

  test("parar no meio do trecho paga os abates feitos e nada mais", () => {
    const expedition = { runner: greenFieldsWaveRunner, seed: "stop", character: warrior };
    const { startedAtMs, trace } = firstTrecho(expedition);
    const [first] = trace.flatMap((event) => event.kind === "knockout" ? [event.atMs] : []);
    const stopMs = startedAtMs + (first ?? Number.NaN) + 1;
    const open = settle(expedition, [stopMs]);
    expect(open.total.victories).toBe(1);
    const closed = advanceRunner(expedition.runner, {
      checkpoint: open.checkpoint, seed: expedition.seed, fromMs: stopMs, toMs: stopMs, closing: true, reserved: reserve(10n),
    });
    expect(closed).toMatchObject({ gold: 0n, experience: 0n, loot: [], equipmentGrants: [], lastEncounter: null,
      totals: { victories: 0, defeats: 0, draws: 0, interrupted: 1 } });
  });
});
