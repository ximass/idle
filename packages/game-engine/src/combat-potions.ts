import { BPS_SCALE } from "@medieval-rpg/game-types";
import type { CombatantState, CombatState } from "./combat-state.js";

export function needsPotion(hp: number, maxHp: number, thresholdBps: number): boolean {
  return hp > 0 && hp < maxHp && BigInt(hp) * BigInt(BPS_SCALE) <= BigInt(maxHp) * BigInt(thresholdBps);
}

export function useAutoPotion(state: CombatState, target: CombatantState): void {
  const potion = state.autoPotion;
  if (potion === undefined || potion.used >= potion.budget || target.side !== "players"
    || !needsPotion(target.hp, target.stats.maxHp, potion.thresholdBps)) return;

  const healed = Number(BigInt(target.stats.maxHp) * BigInt(potion.healBps) / BigInt(BPS_SCALE));
  const effectiveHealing = Math.min(target.stats.maxHp - target.hp, Math.max(1, healed));
  target.hp += effectiveHealing;
  potion.used += 1n;
  state.trace?.push({
    kind: "potion", atMs: state.timeline.nowMs, itemId: potion.itemId, targetId: target.id, effectiveHealing,
  });
}
