import type { Milliseconds } from "./stats.js";

export const TIMELINE_SCHEMA_VERSION = 1;

/** Dados do evento preservados no checkpoint JSON. Use null para eventos sem dados. */
export type TimelinePayload =
  | null
  | boolean
  | number
  | string
  | readonly TimelinePayload[]
  | { readonly [key: string]: TimelinePayload };

export interface ScheduledEvent<Payload extends TimelinePayload> {
  readonly atMs: Milliseconds;
  readonly sequence: number;
  readonly payload: Payload;
}

export interface TimelineLimits {
  readonly maxEvents: number;
  readonly maxEventsPerInstant: number;
}

export interface TimelineSnapshot<Payload extends TimelinePayload> {
  readonly schemaVersion: typeof TIMELINE_SCHEMA_VERSION;
  readonly nowMs: Milliseconds;
  readonly nextSequence: number;
  readonly processedEvents: number;
  readonly eventsAtCurrentMs: number;
  readonly limits: TimelineLimits;
  /** Ordem por instante virtual e, em seguida, por sequência crescente. */
  readonly pending: readonly ScheduledEvent<Payload>[];
}

export type TimelineStep<Payload extends TimelinePayload> =
  | {
      readonly status: "batch";
      readonly timeline: TimelineSnapshot<Payload>;
      readonly events: readonly ScheduledEvent<Payload>[];
    }
  | { readonly status: "cutoff"; readonly timeline: TimelineSnapshot<Payload> }
  | {
      readonly status: "event-limit";
      readonly limit: keyof TimelineLimits;
      readonly atMs: Milliseconds;
    };
