import {
  type Milliseconds,
  type ScheduledEvent,
  TIMELINE_SCHEMA_VERSION,
  type TimelineLimits,
  type TimelinePayload,
  type TimelineSnapshot,
  type TimelineStep,
} from "@medieval-rpg/game-types";
import { integer, requireValue } from "./numeric.js";

// Todo evento precisa caber antes de algum corte exclusivo seguro.
const maxEventTimeMs = Number.MAX_SAFE_INTEGER - 1;

function requireRecord(value: unknown, field: string): asserts value is Record<string, unknown> {
  requireValue(
    typeof value === "object" && value !== null && !Array.isArray(value),
    field,
    "esperado objeto",
  );
}

function readLimits(value: unknown): TimelineLimits {
  requireRecord(value, "timeline.limits");
  return {
    maxEvents: integer(value.maxEvents, "timeline.limits.maxEvents", 1),
    maxEventsPerInstant: integer(
      value.maxEventsPerInstant,
      "timeline.limits.maxEventsPerInstant",
      1,
    ),
  };
}

function validatePayload(value: unknown, field: string, ancestors?: Set<object>): void {
  if (value === null || typeof value === "string" || typeof value === "boolean") return;
  if (typeof value === "number") {
    requireValue(
      Number.isFinite(value) && !Object.is(value, -0),
      field,
      "número sem representação JSON exata",
    );
    return;
  }
  requireValue(typeof value === "object", field, "esperado valor JSON");
  const path = ancestors ?? new Set<object>();
  requireValue(!path.has(value), field, "referência circular");
  path.add(value);

  const keys = Reflect.ownKeys(value);
  const prototype: unknown = Object.getPrototypeOf(value);
  if (Array.isArray(value)) {
    requireValue(
      prototype === Array.prototype && keys.length === value.length + 1,
      field,
      "esperado array denso sem propriedades extras",
    );
    for (let index = 0; index < value.length; index += 1) {
      validatePayloadProperty(value, index, field, path);
    }
  } else {
    requireValue(
      prototype === Object.prototype || prototype === null,
      field,
      "esperado objeto simples",
    );
    for (const key of keys) {
      requireValue(typeof key === "string", field, "esperada chave textual");
      validatePayloadProperty(value, key, field, path);
    }
  }
  path.delete(value);
}

function validatePayloadProperty(
  value: object,
  key: string | number,
  field: string,
  path: Set<object>,
): void {
  const property = Object.getOwnPropertyDescriptor(value, key);
  requireValue(
    property?.enumerable === true && "value" in property,
    field,
    "esperada propriedade de dados enumerável",
  );
  validatePayload(property.value, field, path);
}

export function createTimeline<Payload extends TimelinePayload>(
  limits: TimelineLimits,
): TimelineSnapshot<Payload> {
  return {
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    nowMs: 0,
    nextSequence: 0,
    processedEvents: 0,
    eventsAtCurrentMs: 0,
    limits: readLimits(limits),
    pending: [],
  };
}

/** O payload deve ser um valor JSON imutável do domínio. */
export function scheduleTimelineEvent<Payload extends TimelinePayload>(
  timeline: TimelineSnapshot<Payload>,
  atMs: Milliseconds,
  payload: NoInfer<Payload>,
): { readonly timeline: TimelineSnapshot<Payload>; readonly sequence: number } {
  const time = integer(atMs, "event.atMs", timeline.nowMs, maxEventTimeMs) + 0;
  const sequence = timeline.nextSequence;
  requireValue(sequence < Number.MAX_SAFE_INTEGER, "timeline.nextSequence", "sequência esgotada");
  validatePayload(payload, "event.payload");

  const pending = [...timeline.pending];
  const nextInstant = pending.findIndex((event) => event.atMs > time);
  pending.splice(nextInstant === -1 ? pending.length : nextInstant, 0, {
    atMs: time,
    sequence,
    payload,
  });
  return {
    timeline: { ...timeline, pending, nextSequence: sequence + 1 },
    sequence,
  };
}

/** Cancelar um evento ausente, já consumido ou já cancelado é uma operação idempotente. */
export function cancelTimelineEvent<Payload extends TimelinePayload>(
  timeline: TimelineSnapshot<Payload>,
  sequence: number,
): TimelineSnapshot<Payload> {
  const id = integer(sequence, "event.sequence");
  const index = timeline.pending.findIndex((event) => event.sequence === id);
  if (index === -1) return timeline;

  const pending = [...timeline.pending];
  pending.splice(index, 1);
  return { ...timeline, pending };
}

/** Retira um lote de um único instante em [nowMs, cutoffMs), ou avança até o corte. */
export function takeNextTimelineBatch<Payload extends TimelinePayload>(
  timeline: TimelineSnapshot<Payload>,
  cutoffMs: Milliseconds,
): TimelineStep<Payload> {
  const cutoff = integer(cutoffMs, "cutoffMs", timeline.nowMs) + 0;
  const first = timeline.pending[0];
  if (first === undefined || first.atMs >= cutoff) {
    return {
      status: "cutoff",
      timeline:
        cutoff === timeline.nowMs ? timeline : { ...timeline, nowMs: cutoff, eventsAtCurrentMs: 0 },
    };
  }

  const { atMs } = first;
  const nextInstant = timeline.pending.findIndex((event) => event.atMs > atMs);
  const count = nextInstant === -1 ? timeline.pending.length : nextInstant;
  const alreadyAtInstant = atMs === timeline.nowMs ? timeline.eventsAtCurrentMs : 0;
  const { maxEvents, maxEventsPerInstant } = timeline.limits;
  if (count > maxEvents - timeline.processedEvents) {
    return { status: "event-limit", limit: "maxEvents", atMs };
  }
  if (count > maxEventsPerInstant - alreadyAtInstant) {
    return { status: "event-limit", limit: "maxEventsPerInstant", atMs };
  }

  return {
    status: "batch",
    events: timeline.pending.slice(0, count),
    timeline: {
      ...timeline,
      nowMs: atMs,
      processedEvents: timeline.processedEvents + count,
      eventsAtCurrentMs: alreadyAtInstant + count,
      pending: timeline.pending.slice(count),
    },
  };
}

/** O leitor do domínio valida e copia o payload de cada evento restaurado. */
export function restoreTimeline<Payload extends TimelinePayload>(
  snapshot: unknown,
  readPayload: (value: unknown) => Payload,
): TimelineSnapshot<Payload> {
  requireRecord(snapshot, "timeline");
  requireValue(
    snapshot.schemaVersion === TIMELINE_SCHEMA_VERSION,
    "timeline.schemaVersion",
    "versão incompatível",
  );
  const limits = readLimits(snapshot.limits);
  const nowMs = integer(snapshot.nowMs, "timeline.nowMs") + 0;
  const nextSequence = integer(snapshot.nextSequence, "timeline.nextSequence") + 0;
  const processedEvents =
    integer(
      snapshot.processedEvents,
      "timeline.processedEvents",
      0,
      Math.min(limits.maxEvents, nextSequence),
    ) + 0;
  const eventsAtCurrentMs =
    integer(
      snapshot.eventsAtCurrentMs,
      "timeline.eventsAtCurrentMs",
      0,
      Math.min(limits.maxEventsPerInstant, processedEvents),
    ) + 0;
  requireValue(
    nowMs !== 0 || eventsAtCurrentMs === processedEvents,
    "timeline.eventsAtCurrentMs",
    "no instante zero, o total processado deve coincidir com o total do instante",
  );
  requireValue(
    Array.isArray(snapshot.pending) && snapshot.pending.length <= nextSequence - processedEvents,
    "timeline.pending",
    "fila incompatível com a sequência e o total processado",
  );

  const pending: ScheduledEvent<Payload>[] = [];
  const sequences = new Set<number>();
  const entries: readonly unknown[] = snapshot.pending;
  for (const [index, raw] of entries.entries()) {
    const field = `timeline.pending[${index}]`;
    requireRecord(raw, field);
    const atMs = integer(raw.atMs, `${field}.atMs`, nowMs, maxEventTimeMs) + 0;
    const sequence = integer(raw.sequence, `${field}.sequence`, 0, nextSequence - 1) + 0;
    const previous = pending.at(-1);
    requireValue(!sequences.has(sequence), `${field}.sequence`, "sequência duplicada");
    requireValue(
      previous === undefined ||
        atMs > previous.atMs ||
        (atMs === previous.atMs && sequence > previous.sequence),
      field,
      "fila fora de ordem",
    );
    requireValue("payload" in raw, `${field}.payload`, "payload ausente");
    const payload = readPayload(raw.payload);
    validatePayload(payload, `${field}.payload`);
    pending.push({ atMs, sequence, payload });
    sequences.add(sequence);
  }

  return {
    schemaVersion: TIMELINE_SCHEMA_VERSION,
    nowMs,
    nextSequence,
    processedEvents,
    eventsAtCurrentMs,
    limits,
    pending,
  };
}
