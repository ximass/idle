import type { EncounterScene, ReplayAffliction, ReplayBarrier, ReplayEvent } from "@medieval-rpg/contracts";

export type BattleTimeline = Pick<EncounterScene, "combatants" | "durationMs" | "events" | "casts" | "barriers" | "afflictions" | "completed" | "dungeonCleared">;

export const entranceMs = 680;
export const aftermathMs = 1_150;
export const liveEntranceMs = 440;
export const liveAftermathMs = 320;
export const liveBufferMs = 400;

/** Numa parcial só sabemos quais golpes existem até durationMs. Preserve a
 * antecipação da corrida longa antes de uma próxima parcial poder revelar
 * outro contato. Replays fechados e o fim confirmado não retêm esse tempo. */
export function partialVisualLimit(timeline: BattleTimeline): number {
  const longRun = timeline.combatants.some(c => c.classId === "rogue" && (c.position === "middle" || c.position === "rear"));
  return timeline.durationMs - (longRun && !timeline.completed ? liveBufferMs : 0);
}

export function startingTime(timeline: BattleTimeline, live: boolean): number {
  if (!live) return -entranceMs;
  if ((timeline.completed && timeline.durationMs > liveBufferMs) || timeline.durationMs > 2_800) {
    return timeline.durationMs - liveBufferMs;
  }
  return -liveEntranceMs;
}

export function skillName(cast: Pick<NonNullable<BattleTimeline["casts"]>[number], "name" | "skillId">): string {
  if (cast.skillId === "bristleback-gore" && !cast.name) return "Investida de Presas";
  return cast.name ?? cast.skillId.replaceAll("-", " ").replace(/^./, (letter) => letter.toUpperCase());
}

/** Reconstrução pelo cursor, inclusive após pausa ou salto para trás. */
export function afflictionsAt(events: readonly ReplayAffliction[], atMs: number) {
  const active = new Map<string, ReplayAffliction>();
  for (const event of events) {
    if (event.atMs > atMs) break;
    const key = `${event.effect}:${event.targetId}`;
    if (event.active) active.set(key, event);
    else active.delete(key);
  }
  return active.values();
}

/** Uma placa por alvo, mesmo com proteções de mais de um conjurador. */
export function sacredBarriersAt(events: readonly ReplayBarrier[], atMs: number): Map<string, ReplayBarrier> {
  const active = new Map<string, ReplayBarrier>();
  for (const event of events) {
    if (event.atMs > atMs) break;
    if (event.skillId !== "holy-shield" && event.skillId !== "holy-bastion") continue;
    const key = JSON.stringify([event.targetId, event.sourceId, event.skillId]);
    if (event.change === "applied") {
      active.delete(key);
      active.set(key, event);
    } else active.delete(key);
  }
  return new Map(Array.from(active.values(), (event) => [event.targetId, event]));
}

export interface CombatantFrame {
  readonly hp: number;
  readonly maxHp: number;
  readonly knockedOut: boolean;
}

export interface ReplayFrame {
  /** Quantidade de eventos com `atMs` menor ou igual ao instante. */
  readonly applied: number;
  readonly combatants: ReadonlyMap<string, CombatantFrame>;
  readonly knockedOut: ReadonlyMap<string, number>;
}

/**
 * Estado visual após os eventos confirmados até `atMs`. Depende só dos eventos recebidos;
 * velocidade, pausa ou saltos não mudam o resultado exibido.
 */
export function frameAt(replay: BattleTimeline, atMs: number): ReplayFrame {
  const combatants = new Map<string, CombatantFrame>(
    replay.combatants.map(({ id, hp, maxHp }) => [id, { hp, maxHp, knockedOut: hp === 0 }]),
  );
  const knockedOut = new Map<string, number>();
  let applied = 0;
  for (const event of replay.events) {
    if (event.atMs > atMs) break;
    applied += 1;
    if (event.kind === "knockout") knockedOut.set(event.combatantId, event.atMs);
    apply(combatants, event);
  }
  return { applied, combatants, knockedOut };
}

function apply(combatants: Map<string, CombatantFrame>, event: ReplayEvent): void {
  if (event.kind === "knockout") {
    const target = combatants.get(event.combatantId);
    if (target !== undefined) combatants.set(event.combatantId, { ...target, hp: 0, knockedOut: true });
    return;
  }
  const target = combatants.get(event.targetId);
  if (target === undefined) return;
  const hp = event.kind === "attack" ? Math.max(0, target.hp - event.damage) : Math.min(target.maxHp, target.hp + event.amount);
  combatants.set(event.targetId, { ...target, hp });
}

/** Eventos estritamente depois de `fromMs` e até `toMs`, na ordem confirmada. */
export function eventsBetween(replay: BattleTimeline, fromMs: number, toMs: number): ReplayEvent[] {
  return replay.events.filter(({ atMs }) => atMs > fromMs && atMs <= toMs);
}

export const replaySpeeds = [1, 2, 4] as const;
export type ReplaySpeed = (typeof replaySpeeds)[number];
