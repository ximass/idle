import {
  COMBAT_CHECKPOINT_SCHEMA_VERSION,
  type CombatantCheckpoint,
  type CombatCheckpoint,
  type CombatCheckpointInput,
  type CombatEvent,
  RANDOM_ALGORITHM,
  type ScheduledEvent,
  TIMELINE_SCHEMA_VERSION,
} from "@medieval-rpg/game-types";
import { readDecimal, readIdentifier, readList, readRecord } from "./checkpoint-input.js";
import {
  combatAllies,
  combatStatusKey,
  type CombatantState,
  type CombatState,
  refreshCombatantStats,
} from "./combat-state.js";
import { captureWaves, restoreWaves } from "./combat-waves.js";
import { damageResidueScale } from "./damage.js";
import { bpsScale, integer, requireValue, validateResidue } from "./numeric.js";
import { restoreRandomState } from "./random.js";
import { MANA_REGEN_RESIDUE_SCALE } from "./resources.js";
import { restoreTimeline } from "./timeline.js";
import { IncompatibleVersionsError } from "./validate-combat-data.js";

const counters = ["basicAttacks", "hits", "criticalHits", "blocks", "skillsCast"] as const;
const totals = [
  "damageDealt",
  "damageReceived",
  "manaSpent",
  "healingDone",
  "overheal",
  "damageAbsorbed",
] as const;

function captureCombatant(actor: CombatantState): CombatantCheckpoint {
  const cast = actor.cast;
  return {
    combatantId: actor.id,
    hp: actor.hp,
    mp: actor.mp,
    manaResidue: actor.manaResidue.toString(),
    damageResidues: Array.from(actor.damageResidues, ([id, amount]) => [id, amount.toString()]),
    healResidues: Array.from(actor.healResidues, ([id, amount]) => [id, amount.toString()]),
    actionReadyAtMs: actor.actions.map(({ readyAtMs }) => readyAtMs),
    triggerReadyAtMs: actor.triggers.map(({ readyAtMs }) => readyAtMs),
    statuses: Array.from(actor.statuses.values(), (status) => ({
      sourceId: status.sourceId,
      skillId: status.skillId,
      effectIndex: status.effectIndex,
      ...(status.stackIndex === 0 ? {} : { stackIndex: status.stackIndex }),
      expiresAtMs: status.expiresAtMs,
      expiresSequence: status.expiresSequence ?? null,
      tickSequence: status.tickSequence ?? null,
      barrierRemaining: status.barrierRemaining,
    })),
    nextActionSequence: actor.nextActionSequence ?? null,
    ...(actor.nextActionAtMs === undefined ? {} : { nextActionAtMs: actor.nextActionAtMs }),
    waitingForStun: actor.waitingForStun,
    cast:
      cast === undefined
        ? null
        : {
            skillId: cast.action.skillId,
            targetId: cast.targetId,
            completesAtMs: cast.completesAtMs,
            sequence: cast.sequence ?? null,
          },
    lastControlAtMs: actor.lastControlAtMs ?? null,
    resistanceBps: actor.resistanceBps + 0,
    ...(actor.arriveSequence === undefined ? {} : { arriveSequence: actor.arriveSequence }),
    ...(actor.waitingForTarget ? { waitingForTarget: true as const } : {}),
    metrics: {
      basicAttacks: actor.basicAttacks,
      hits: actor.hits,
      criticalHits: actor.criticalHits,
      blocks: actor.blocks,
      skillsCast: actor.skillsCast,
      damageDealt: actor.damageDealt.toString(),
      damageReceived: actor.damageReceived.toString(),
      manaSpent: actor.manaSpent.toString(),
      healingDone: actor.healingDone.toString(),
      overheal: actor.overheal.toString(),
      damageAbsorbed: actor.damageAbsorbed.toString(),
      controlledMs: actor.controlledMs,
    },
  };
}

export function captureCombatCheckpoint(
  initialInput: CombatCheckpointInput,
  state: CombatState,
): CombatCheckpoint {
  return {
    schemaVersion: COMBAT_CHECKPOINT_SCHEMA_VERSION,
    initialInput,
    timeline: state.timeline,
    random: state.random,
    combatants: state.actors.map(captureCombatant),
    measureControl: state.measureControl,
    ...(state.autoPotion === undefined ? {} : { potionsUsed: state.autoPotion.used.toString() }),
    ...(state.waves === undefined ? {} : { waves: captureWaves(state.waves) }),
  };
}

function requireSchema(value: unknown, expected: number, field: string): void {
  if (integer(value, field, 1) !== expected) {
    throw new IncompatibleVersionsError(`${field}: versão incompatível`);
  }
}

export function readCombatCheckpoint(value: unknown): Record<string, unknown> {
  const checkpoint = readRecord(value, "checkpoint");
  requireSchema(
    checkpoint.schemaVersion,
    COMBAT_CHECKPOINT_SCHEMA_VERSION,
    "checkpoint.schemaVersion",
  );
  return checkpoint;
}

export function readBoolean(value: unknown, field: string): boolean {
  requireValue(typeof value === "boolean", field, "esperado booleano");
  return value;
}

function readEvent(value: unknown): CombatEvent {
  const event = readRecord(value, "event");
  const actorId = readIdentifier(event.actorId, "event.actorId");
  const { kind } = event;
  if (kind === "action" || kind === "cast" || kind === "arrive" || kind === "wave") return { kind, actorId };
  // Reações de tempo zero são drenadas junto com o instante que as criou.
  requireValue(kind === "expire" || kind === "tick", "event.kind", "evento inválido no checkpoint");
  return { kind, actorId, statusKey: readIdentifier(event.statusKey, "event.statusKey") };
}

type PendingEvents = Map<number, ScheduledEvent<CombatEvent>>;

function matchEvent(
  pending: PendingEvents,
  value: unknown,
  expected: { kind: CombatEvent["kind"]; actorId: string; atMs?: number; statusKey?: string },
): ScheduledEvent<CombatEvent> | undefined {
  if (value === null) return undefined;
  const field = `checkpoint.${expected.kind}.sequence`;
  const sequence = integer(value, field);
  const event = pending.get(sequence);
  requireValue(
    event !== undefined &&
      event.payload.kind === expected.kind &&
      event.payload.actorId === expected.actorId &&
      (expected.atMs === undefined || expected.atMs === event.atMs) &&
      (expected.statusKey === undefined ||
        ("statusKey" in event.payload && event.payload.statusKey === expected.statusKey)),
    field,
    "referência incompatível com a fila",
  );
  pending.delete(sequence);
  return event;
}

function restoreCooldowns(
  entries: readonly { readyAtMs: number }[],
  raw: unknown,
  field: string,
  cutoffMs: number,
): void {
  const saved = readList(raw, field);
  requireValue(saved.length === entries.length, field, "quantidade incompatível com a build");
  for (const [index, entry] of entries.entries()) {
    entry.readyAtMs = integer(saved[index], field, 0, cutoffMs) + 0;
  }
}

function readResidue(value: unknown, scale: bigint, field: string): bigint {
  const residue = BigInt(readDecimal(value, field));
  validateResidue(residue, scale, field);
  return residue;
}

function restoreResidues(
  state: CombatState,
  destination: Map<string, bigint>,
  raw: unknown,
  scale: bigint,
  field: string,
): void {
  for (const value of readList(raw, field)) {
    const entry = readList(value, field);
    const [id, amount] = entry;
    requireValue(
      entry.length === 2 &&
        typeof id === "string" &&
        state.actorsById.has(id) &&
        !destination.has(id),
      field,
      "combatente ausente ou repetido nos resíduos",
    );
    destination.set(id, readResidue(amount, scale, field));
  }
}

function restoreStatuses(
  state: CombatState,
  actor: CombatantState,
  pending: PendingEvents,
  raw: unknown,
): void {
  const { nowMs } = state.timeline;
  for (const entry of readList(raw, "checkpoint.statuses")) {
    const saved = readRecord(entry, "checkpoint.status");
    const sourceId = readIdentifier(saved.sourceId, "status.sourceId");
    const skillId = readIdentifier(saved.skillId, "status.skillId");
    const effectIndex = integer(saved.effectIndex, "status.effectIndex") + 0;
    const action = state.actorsById
      .get(sourceId)
      ?.actions.find((equipped) => equipped.skillId === skillId);
    const effect = action?.rank.effects[effectIndex];
    requireValue(
      effect?.kind === "barrier" ||
        effect?.kind === "control" ||
        effect?.kind === "modifier" ||
        effect?.kind === "reduction" ||
        effect?.kind === "periodic",
      "status.effectIndex",
      "efeito ativo desconhecido",
    );
    const maxStacks = effect.kind === "periodic" ? effect.maxStacks ?? 1 : 1;
    const stackIndex = saved.stackIndex === undefined ? 0 : integer(saved.stackIndex, "status.stackIndex", 0, maxStacks - 1);
    const key = combatStatusKey(sourceId, skillId, effectIndex, stackIndex);
    requireValue(!actor.statuses.has(key), "status", "efeito repetido");
    const expiresAtMs = integer(saved.expiresAtMs, "status.expiresAtMs", nowMs, state.cutoffMs);
    requireValue(
      expiresAtMs - nowMs <= effect.durationMs,
      "status.expiresAtMs",
      "duração incompatível",
    );
    const expiry = matchEvent(pending, saved.expiresSequence, {
      kind: "expire",
      actorId: actor.id,
      atMs: expiresAtMs,
      statusKey: key,
    });
    requireValue(
      (expiry === undefined) === (expiresAtMs === state.cutoffMs),
      "status.expiresSequence",
      "expiração incompatível com o prazo",
    );
    const tick = matchEvent(pending, saved.tickSequence, {
      kind: "tick",
      actorId: actor.id,
      statusKey: key,
    });
    requireValue(
      tick === undefined
        ? effect.kind !== "periodic" || expiresAtMs - nowMs <= effect.tickEveryMs
        : effect.kind === "periodic" &&
            tick.atMs < expiresAtMs &&
            tick.atMs - nowMs <= effect.tickEveryMs,
      "status.tickSequence",
      "tick incompatível com o efeito",
    );
    const barrierRemaining =
      effect.kind === "barrier"
        ? integer(saved.barrierRemaining, "status.barrierRemaining", 1, effect.amount)
        : integer(saved.barrierRemaining, "status.barrierRemaining", 0, 0) + 0;
    actor.statuses.set(key, {
      key,
      sourceId,
      skillId,
      effectIndex,
      stackIndex,
      effect,
      expiresAtMs,
      barrierRemaining,
      expiresSequence: expiry?.sequence,
      tickSequence: tick?.sequence,
    });
  }
}

function restoreCast(
  state: CombatState,
  actor: CombatantState,
  pending: PendingEvents,
  raw: unknown,
): void {
  if (raw === null) return;
  const cast = readRecord(raw, "checkpoint.cast");
  const skillId = readIdentifier(cast.skillId, "cast.skillId");
  const action = actor.actions.find((equipped) => equipped.skillId === skillId);
  requireValue(
    action !== undefined && action.rank.castTimeMs > 0,
    "cast.skillId",
    "conjuração incompatível com a build",
  );
  const targetId = readIdentifier(cast.targetId, "cast.targetId");
  requireValue(state.actorsById.has(targetId), "cast.targetId", "alvo desconhecido");
  const completesAtMs = integer(
    cast.completesAtMs,
    "cast.completesAtMs",
    state.timeline.nowMs,
    state.cutoffMs,
  );
  requireValue(
    completesAtMs - state.timeline.nowMs <= action.rank.castTimeMs,
    "cast.completesAtMs",
    "duração incompatível",
  );
  const event = matchEvent(pending, cast.sequence, {
    kind: "cast",
    actorId: actor.id,
    atMs: completesAtMs,
  });
  requireValue(
    (event === undefined) === (completesAtMs === state.cutoffMs),
    "cast.sequence",
    "conclusão incompatível com o prazo",
  );
  actor.cast = { action, targetId, completesAtMs, sequence: event?.sequence };
}

function restoreCombatant(
  state: CombatState,
  actor: CombatantState,
  pending: PendingEvents,
  saved: Record<string, unknown>,
): void {
  const { cutoffMs, timeline } = state;
  const carriesCooldowns = actor === state.continuingPlayer;
  const cooldownLimit = carriesCooldowns ? Number.MAX_SAFE_INTEGER : cutoffMs;
  restoreCooldowns(actor.actions, saved.actionReadyAtMs, "checkpoint.actionReadyAtMs", cooldownLimit);
  restoreCooldowns(actor.triggers, saved.triggerReadyAtMs, "checkpoint.triggerReadyAtMs", cooldownLimit);
  restoreStatuses(state, actor, pending, saved.statuses);
  refreshCombatantStats(actor, state.rules, combatAllies(state, actor));
  actor.hp = integer(saved.hp, "checkpoint.hp", 0, actor.stats.maxHp) + 0;
  actor.mp = integer(saved.mp, "checkpoint.mp", 0, actor.stats.maxMp) + 0;
  actor.manaResidue = readResidue(
    saved.manaResidue,
    MANA_REGEN_RESIDUE_SCALE,
    "checkpoint.manaResidue",
  );
  restoreResidues(
    state,
    actor.damageResidues,
    saved.damageResidues,
    damageResidueScale(state.rules, state.advancedSkills),
    "checkpoint.damageResidues",
  );
  restoreResidues(
    state,
    actor.healResidues,
    saved.healResidues,
    state.advancedSkills ? bpsScale ** 2n : bpsScale,
    "checkpoint.healResidues",
  );
  const nextAction = matchEvent(pending, saved.nextActionSequence, {
    kind: "action",
    actorId: actor.id,
  });
  actor.nextActionSequence = nextAction?.sequence;
  delete actor.nextActionAtMs;
  if (carriesCooldowns) {
    if (nextAction !== undefined || saved.nextActionAtMs !== undefined) {
      const atMs = integer(saved.nextActionAtMs, "checkpoint.nextActionAtMs", timeline.nowMs);
      requireValue(nextAction === undefined ? atMs >= cutoffMs : atMs === nextAction.atMs,
        "checkpoint.nextActionAtMs", "janela de ação incompatível");
      actor.nextActionAtMs = atMs;
    }
  }
  actor.waitingForStun = readBoolean(saved.waitingForStun, "checkpoint.waitingForStun");
  restoreCast(state, actor, pending, saved.cast);
  requireValue(
    actor.nextActionSequence === undefined || actor.cast === undefined,
    "checkpoint.cast",
    "conjuração e janela de ação simultâneas",
  );
  requireValue(
    actor.hp > 0 ||
      (actor.cast === undefined &&
        actor.nextActionSequence === undefined &&
        actor.statuses.size === 0),
    "checkpoint.hp",
    "combatente nocauteado com ações ou efeitos ativos",
  );
  actor.lastControlAtMs =
    saved.lastControlAtMs === null
      ? undefined
      : integer(saved.lastControlAtMs, "checkpoint.lastControlAtMs", 0, timeline.nowMs - 1) + 0;
  const maxResistance = state.rules.skillCombat?.controlResistance.maxBps ?? 0;
  actor.resistanceBps = integer(
    saved.resistanceBps,
    "checkpoint.resistanceBps",
    0,
    state.skillsEnabled && actor.lastControlAtMs !== undefined ? maxResistance : 0,
  ) + 0;
  const metrics = readRecord(saved.metrics, "checkpoint.metrics");
  for (const key of counters) actor[key] = integer(metrics[key], `checkpoint.metrics.${key}`) + 0;
  for (const key of totals)
    actor[key] = BigInt(readDecimal(metrics[key], `checkpoint.metrics.${key}`));
  actor.controlledMs = integer(
    metrics.controlledMs,
    "checkpoint.metrics.controlledMs",
    0,
    state.measureControl ? timeline.nowMs : 0,
  ) + 0;
}

export function restoreCombatCheckpoint(
  state: CombatState,
  checkpoint: Record<string, unknown>,
  deferTimeoutAtCutoff: boolean,
): void {
  const timelineData = readRecord(checkpoint.timeline, "timeline");
  requireSchema(timelineData.schemaVersion, TIMELINE_SCHEMA_VERSION, "timeline.schemaVersion");
  const timeline = restoreTimeline(timelineData, readEvent);
  requireValue(
    (timeline.nowMs < state.cutoffMs || (deferTimeoutAtCutoff && timeline.nowMs === state.cutoffMs))
      && timeline.eventsAtCurrentMs === 0,
    "timeline.nowMs",
    "corte exclusivo fora do prazo do combate",
  );
  requireValue(
    timeline.pending.every(({ atMs }) => atMs < state.cutoffMs),
    "timeline.pending",
    "evento fora do prazo do combate",
  );
  state.timeline = timeline;
  if (state.autoPotion === undefined) {
    requireValue(checkpoint.potionsUsed === undefined, "checkpoint.potionsUsed", "política incompatível");
  } else {
    const used = BigInt(readDecimal(checkpoint.potionsUsed, "checkpoint.potionsUsed"));
    requireValue(used <= state.autoPotion.budget && (timeline.nowMs > 0 || used === 0n),
      "checkpoint.potionsUsed", "consumo incompatível com a reserva ou o relógio");
    state.autoPotion.used = used;
  }
  const random = readRecord(checkpoint.random, "randomState");
  if (typeof random.algorithm === "string" && random.algorithm !== RANDOM_ALGORITHM) {
    throw new IncompatibleVersionsError("randomState.algorithm: versão incompatível");
  }
  state.random = restoreRandomState(random);
  const pending = new Map(timeline.pending.map((event) => [event.sequence, event]));
  const actors = readList(checkpoint.combatants, "checkpoint.combatants");
  requireValue(
    actors.length === state.actors.length,
    "checkpoint.combatants",
    "quantidade incompatível com as equipes",
  );
  const savedActors = state.actors.map((actor, index) => {
    const saved = readRecord(actors[index], "checkpoint.combatant");
    requireValue(
      saved.combatantId === actor.id,
      "checkpoint.combatantId",
      "ordem ou identidade incompatível",
    );
    // A presença de cada origem de aura é determinada pelo HP no checkpoint.
    actor.hp = integer(saved.hp, "checkpoint.hp") + 0;
    return { actor, saved };
  });
  for (const { actor, saved } of savedActors) restoreCombatant(state, actor, pending, saved);
  if (state.waves === undefined) {
    requireValue(checkpoint.waves === undefined
      && savedActors.every(({ saved }) => saved.arriveSequence === undefined && saved.waitingForTarget === undefined),
    "checkpoint.waves", "combate sem ondas");
  } else {
    restoreWaves(state, state.waves, checkpoint.waves,
      new Map(savedActors.map(({ actor, saved }) => [actor.id, saved])),
      (sequence, kind, actorId, atMs) => matchEvent(pending, sequence, { kind, actorId, atMs })?.sequence);
  }
  requireValue(
    pending.size === 0,
    "timeline.pending",
    "evento sem vínculo com o estado do combate",
  );
}
