// Ondas de inimigos (D-346): o motor decide quando cada um surge, chega e ocupa uma vaga de ataque.
// Não há coordenadas; o caminho até o herói é só apresentação (D-052 e D-053).
import type { CombatantId, WaveCheckpoint, WavePlan } from "@medieval-rpg/game-types";
import { readIdentifier, readList, readRecord } from "./checkpoint-input.js";
import {
  cancelCombatEvent,
  type CombatantState,
  type CombatState,
  isPresent,
  scheduleAction,
  scheduleActionWindow,
  scheduleCombatEvent,
  type WaveState,
} from "./combat-state.js";
import { integer, requireValue } from "./numeric.js";

export function readWavePlan(value: unknown): WavePlan {
  const plan = readRecord(value, "waves");
  return {
    waves: Array.from(readList(plan.waves, "waves.waves"), (wave) =>
      Array.from(readList(wave, "waves.waves"), (id) => readIdentifier(id, "waves.waves"))),
    intervalMs: integer(plan.intervalMs, "waves.intervalMs", 1),
    approachMs: integer(plan.approachMs, "waves.approachMs", 1),
    maxAlive: integer(plan.maxAlive, "waves.maxAlive", 1),
    maxEngaged: integer(plan.maxEngaged, "waves.maxEngaged", 1),
  };
}

/** Exige que o plano cubra cada inimigo uma única vez e que toda onda caiba no campo. */
export function createWaveState(value: unknown, enemies: readonly CombatantId[], team: readonly CombatantState[]): WaveState {
  const plan = readWavePlan(value);
  const order = new Map(enemies.map((id, index) => [id, index]));
  const listed = new Set<CombatantId>();
  const waves = plan.waves.map((wave) => {
    requireValue(wave.length >= 1 && wave.length <= plan.maxAlive, "waves.waves", "onda vazia ou maior que maxAlive");
    for (const id of wave) {
      requireValue(order.has(id) && !listed.has(id), "waves.waves", "inimigo desconhecido ou repetido");
      listed.add(id);
    }
    return wave.toSorted((first, second) => (order.get(first) ?? 0) - (order.get(second) ?? 0));
  });
  requireValue(listed.size === enemies.length, "waves.waves", "cada inimigo deve aparecer em uma onda");
  requireValue(team.every(({ allyModifiers }) => allyModifiers.length === 0), "waves", "auras de inimigos não são suportadas com ondas");

  const actors = new Map(team.map((actor) => [actor.id, actor]));
  for (const actor of team) actor.presence = "pending";
  return {
    plan,
    members: waves.map((wave) => wave.map((id) => actors.get(id) as CombatantState)),
    // Ordem de chegada: ondas na ordem do plano e, dentro da onda, a ordem da entrada.
    queue: waves.flat().map((id) => actors.get(id) as CombatantState),
    spawnTimesMs: [],
    timerSequence: undefined,
    defeated: [],
  };
}

function onField(waves: WaveState): number {
  return waves.queue.reduce((count, { hp, presence }) => count + Number(hp > 0 && presence !== "pending"), 0);
}

function tracePresence(state: CombatState, change: "spawn" | "arrive" | "engage", actor: CombatantState, wave: number): void {
  state.trace?.push({ kind: "presence", change, atMs: state.timeline.nowMs, combatantId: actor.id, wave });
}

function waveOf(waves: WaveState, actor: CombatantState): number {
  return waves.members.findIndex((members) => members.includes(actor));
}

export function spawnWave(state: CombatState, waves: WaveState): void {
  const index = waves.spawnTimesMs.length;
  const members = waves.members[index];
  if (members === undefined) return;
  cancelCombatEvent(state, waves.timerSequence);
  waves.timerSequence = undefined;
  waves.spawnTimesMs.push(state.timeline.nowMs);
  for (const actor of members) {
    actor.presence = "approaching";
    tracePresence(state, "spawn", actor, index);
    actor.arriveSequence = scheduleCombatEvent(state, waves.plan.approachMs, { kind: "arrive", actorId: actor.id });
  }
  const next = waves.members[index + 1]?.[0];
  if (next !== undefined) {
    waves.timerSequence = scheduleCombatEvent(state, waves.plan.intervalMs, { kind: "wave", actorId: next.id });
  }
}

/** Ocupa as vagas livres com quem espera há mais tempo; o intervalo de ataque começa a contar aqui. */
function engageWaiting(state: CombatState, waves: WaveState): void {
  let free = waves.plan.maxEngaged
    - waves.queue.reduce((count, { hp, presence }) => count + Number(hp > 0 && presence === "engaged"), 0);
  for (const actor of waves.queue) {
    if (free <= 0) return;
    if (actor.hp === 0 || actor.presence !== "waiting") continue;
    actor.presence = "engaged";
    free -= 1;
    tracePresence(state, "engage", actor, waveOf(waves, actor));
    scheduleAction(state, actor);
  }
}

/** Processa as chegadas de um instante e acorda, neste mesmo instante, quem aguardava alvo. */
export function arriveEnemies(state: CombatState, arrivals: readonly { actor: CombatantState; sequence: number }[]): void {
  const waves = state.waves;
  if (waves === undefined || arrivals.length === 0) return;
  for (const { actor, sequence } of arrivals) {
    if (actor.hp === 0 || actor.arriveSequence !== sequence) continue;
    actor.arriveSequence = undefined;
    actor.presence = "waiting";
    tracePresence(state, "arrive", actor, waveOf(waves, actor));
  }
  engageWaiting(state, waves);
  for (const actor of state.teams[0].actors) {
    if (actor.hp === 0 || !actor.waitingForTarget) continue;
    actor.waitingForTarget = false;
    cancelCombatEvent(state, actor.nextActionSequence);
    scheduleActionWindow(state, actor, 0);
  }
}

/** Depois dos efeitos de um instante: repõe vagas e faz surgir a onda devida que couber no campo. */
export function advanceWaves(state: CombatState): void {
  const waves = state.waves;
  if (waves === undefined) return;
  engageWaiting(state, waves);
  const next = waves.members[waves.spawnTimesMs.length];
  const last = waves.spawnTimesMs.at(-1);
  if (next === undefined || last === undefined) return;
  const alive = onField(waves);
  const elapsed = state.timeline.nowMs - last >= waves.plan.intervalMs;
  // O temporizador já disparou; a onda retida passa a depender só das quedas.
  if (elapsed) waves.timerSequence = undefined;
  if ((alive === 0 || elapsed) && alive + next.length <= waves.plan.maxAlive) spawnWave(state, waves);
}

const supportTargets: ReadonlySet<string> = new Set(["self", "all-allies", "lowest-hp-ally", "afflicted-ally"]);

/**
 * Sem alvo, a janela fica pronta: o personagem age na próxima chegada. Se antes disso uma cura ou proteção
 * sair da recarga, a janela volta nesse instante para avaliar a condição.
 */
export function parkActionWindow(state: CombatState, actor: CombatantState): void {
  actor.waitingForTarget = true;
  const now = state.timeline.nowMs;
  const wakes = actor.actions
    .filter((action) => supportTargets.has(action.target) && action.readyAtMs > now)
    .map(({ readyAtMs }) => readyAtMs);
  if (wakes.length > 0) scheduleActionWindow(state, actor, Math.min(...wakes) - now);
}

export function captureWaves(waves: WaveState): WaveCheckpoint {
  return {
    spawnTimesMs: [...waves.spawnTimesMs],
    timerSequence: waves.timerSequence ?? null,
    defeated: [...waves.defeated],
  };
}

/** Surgimentos gravados: definem quem está pendente, se aproximando ou em campo. */
function restoreSpawns(state: CombatState, waves: WaveState, raw: unknown): void {
  const { nowMs } = state.timeline;
  const saved = readList(readRecord(raw, "checkpoint.waves").spawnTimesMs, "checkpoint.waves.spawnTimesMs");
  requireValue(saved.length >= 1 && saved.length <= waves.members.length, "checkpoint.waves.spawnTimesMs", "quantidade incompatível");
  for (const [index, value] of saved.entries()) {
    const previous = waves.spawnTimesMs.at(-1);
    const atMs = integer(value, "checkpoint.waves.spawnTimesMs", previous === undefined ? 0 : previous + 1, nowMs);
    requireValue(previous !== undefined || atMs === 0, "checkpoint.waves.spawnTimesMs", "a primeira onda surge em zero");
    waves.spawnTimesMs.push(atMs);
    for (const actor of waves.members[index] ?? []) {
      // O corte é exclusivo: uma chegada no próprio instante do checkpoint ainda não aconteceu.
      actor.presence = atMs + waves.plan.approachMs >= nowMs ? "approaching" : "waiting";
    }
  }
}

type MatchWaveEvent = (
  sequence: unknown, kind: "arrive" | "wave", actorId: CombatantId, atMs: number,
) => number | undefined;

/** Valida chegada, vagas, temporizador e quedas depois de restaurar os combatentes. */
export function restoreWaves(
  state: CombatState, waves: WaveState, raw: unknown,
  savedActors: ReadonlyMap<CombatantId, Record<string, unknown>>, match: MatchWaveEvent,
): void {
  restoreSpawns(state, waves, raw);
  const { nowMs } = state.timeline;
  const record = readRecord(raw, "checkpoint.waves");
  for (const actor of waves.queue) {
    const saved = savedActors.get(actor.id)?.arriveSequence;
    const untouched = actor.hp === actor.stats.maxHp && actor.statuses.size === 0;
    requireValue(actor.presence === "waiting" || (untouched && actor.cast === undefined && actor.nextActionSequence === undefined),
      "checkpoint.combatants", "inimigo fora do campo com alterações");
    if (actor.presence !== "approaching") {
      requireValue(saved === undefined, "checkpoint.arriveSequence", "chegada incompatível");
      continue;
    }
    const atMs = (waves.spawnTimesMs[waveOf(waves, actor)] ?? 0) + waves.plan.approachMs;
    actor.arriveSequence = match(saved ?? null, "arrive", actor.id, atMs);
    requireValue((actor.arriveSequence === undefined) === (atMs >= state.cutoffMs),
      "checkpoint.arriveSequence", "chegada incompatível com o prazo");
  }

  let free = waves.plan.maxEngaged;
  for (const actor of waves.queue) {
    if (actor.presence === "waiting" && actor.hp > 0 && free > 0) {
      actor.presence = "engaged";
      free -= 1;
    }
    requireValue(actor.presence === "engaged" || actor.hp === 0
      || (actor.cast === undefined && actor.nextActionSequence === undefined),
    "checkpoint.combatants", "inimigo sem vaga com ações");
  }

  const defeated = readList(record.defeated, "checkpoint.waves.defeated");
  const down = waves.queue.filter(({ hp }) => hp === 0);
  requireValue(defeated.length === down.length && new Set(defeated).size === down.length
    && down.every(({ id, presence }) => presence !== "approaching" && presence !== "pending" && defeated.includes(id)),
  "checkpoint.waves.defeated", "quedas incompatíveis com o campo");
  waves.defeated.push(...(defeated as CombatantId[]));

  const next = waves.members[waves.spawnTimesMs.length];
  const last = waves.spawnTimesMs.at(-1) ?? 0;
  const dueAtMs = last + waves.plan.intervalMs;
  const expected = next !== undefined && dueAtMs >= nowMs && dueAtMs < state.cutoffMs;
  waves.timerSequence = next?.[0] === undefined
    ? undefined
    : match(record.timerSequence, "wave", next[0].id, dueAtMs);
  requireValue((waves.timerSequence !== undefined) === expected && (expected || record.timerSequence === null),
    "checkpoint.waves.timerSequence", "temporizador incompatível");
  if (next !== undefined && nowMs > 0) {
    const alive = onField(waves);
    requireValue(alive > 0 && (dueAtMs >= nowMs || alive + next.length > waves.plan.maxAlive),
      "checkpoint.waves", "onda devida sem surgir");
  }

  const targets = waves.queue.some(isPresent);
  for (const actor of state.actors) {
    const waiting = savedActors.get(actor.id)?.waitingForTarget;
    if (waiting === undefined) continue;
    requireValue(waiting === true && !targets && actor.hp > 0 && actor.cast === undefined
      && state.teams[0].actors.includes(actor), "checkpoint.waitingForTarget", "espera incompatível");
    const window = state.timeline.pending.find(({ sequence }) => sequence === actor.nextActionSequence);
    requireValue(window === undefined
      || actor.actions.some((action) => supportTargets.has(action.target) && action.readyAtMs === window.atMs),
    "checkpoint.waitingForTarget", "janela de espera incompatível");
    actor.waitingForTarget = true;
  }
}
