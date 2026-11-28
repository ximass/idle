import { type Activity, activityDurationMs } from "@medieval-rpg/contracts";

export type ActivityPhase = "running" | "expired" | "finished";

export interface ActivityProgress {
  readonly phase: ActivityPhase;
  /** Fração estimada do período de 12 horas, entre 0 e 1. */
  readonly ratio: number;
  readonly remainingMs: number;
}

/**
 * Estimativa visual do andamento. O período confirmado é `processedMs`; o restante depende do
 * relógio local até a próxima sincronização com o servidor.
 */
export function activityProgress(activity: Activity, now: number): ActivityProgress {
  if (activity.finishedAt !== null) {
    const doneMs = activity.stopMs ?? activityDurationMs;
    return { phase: "finished", ratio: doneMs / activityDurationMs, remainingMs: 0 };
  }
  const started = Date.parse(activity.startedAt);
  const limitMs = activity.stopMs ?? activityDurationMs;
  const elapsed = Math.min(limitMs, Math.max(activity.processedMs, now - started));
  if (elapsed >= limitMs) return { phase: "expired", ratio: limitMs / activityDurationMs, remainingMs: 0 };
  return { phase: "running", ratio: elapsed / activityDurationMs, remainingMs: limitMs - elapsed };
}
