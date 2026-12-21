import type { ReplayEvent } from "@medieval-rpg/contracts";
import { attackLeadMs, attackRecoveryMs } from "./choreography";
import type { BattleTimeline } from "./timeline";

type Attack = Extract<ReplayEvent, { kind: "attack" }>;

// O quadro de uma queda interessa também depois de saltar o replay diretamente
// para o resultado. Não depender da pose que ficou no canvas no último tick.
export function contactAttacksAt(timeline: BattleTimeline, time: number, knockedOut: ReadonlyMap<string, number>): Map<string, Attack> {
  const attacks = new Map<string, Attack>();
  const completed = new Set<string>();
  const key = (source: string, skill: string, at: number) => `${source}:${skill}:${at}`;
  for (const cast of timeline.casts ?? []) {
    if (cast.atMs > time + attackLeadMs) break;
    if (cast.stage === "complete" && cast.atMs > time - attackRecoveryMs) completed.add(key(cast.sourceId, cast.skillId, cast.atMs));
  }
  for (const event of timeline.events) {
    if (event.atMs > time + attackLeadMs) break;
    if (event.kind !== "attack" || event.atMs <= time - attackRecoveryMs || event.atMs > (knockedOut.get(event.sourceId) ?? Infinity)) continue;
    if (event.skillId !== undefined && event.skillId !== "ice-lance" && !completed.has(key(event.sourceId, event.skillId, event.atMs))) continue;
    const previous = attacks.get(event.sourceId);
    if (!previous || Math.abs(time - event.atMs) < Math.abs(time - previous.atMs)) attacks.set(event.sourceId, event);
  }
  return attacks;
}
