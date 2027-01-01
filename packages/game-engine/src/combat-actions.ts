import type { CombatantId, SkillCondition } from "@medieval-rpg/game-types";
import {
  effectPolarity,
  type EffectIntent,
  prepareDamage,
  prepareEffect,
} from "./combat-effects.js";
import {
  combatAllies,
  cooldownReadyAt,
  type CombatantState,
  type CombatState,
  type EquippedCombatAction,
  isPresent,
  scheduleCombatEvent,
  scheduleActionWindow,
  stunnedUntil,
  tauntSource,
} from "./combat-state.js";
import { parkActionWindow } from "./combat-waves.js";
import { bpsScale } from "./numeric.js";
import { calculateManaCost } from "./resources.js";

function lowestHp(
  actors: readonly CombatantState[],
  eligible: (actor: CombatantState) => boolean,
): CombatantState | undefined {
  let lowest: CombatantState | undefined;
  for (const actor of actors) {
    if (!isPresent(actor) || !eligible(actor)) continue;
    if (
      lowest === undefined ||
      BigInt(actor.hp) * BigInt(lowest.stats.maxHp) < BigInt(lowest.hp) * BigInt(actor.stats.maxHp)
    ) {
      lowest = actor;
    }
  }
  return lowest;
}

function conditionMet(
  condition: SkillCondition,
  actor: CombatantState,
  allies: readonly CombatantState[],
  enemies: readonly CombatantState[],
): boolean {
  if (condition.kind === "always") return true;
  // Conta quem pode ser atingido agora: nas ondas, só quem já chegou.
  if (condition.kind === "enemies-at-least") return enemies.filter(isPresent).length >= condition.count;
  const threshold = BigInt(condition.thresholdBps);
  const below = (target: CombatantState) =>
    isPresent(target) && BigInt(target.hp) * bpsScale < BigInt(target.stats.maxHp) * threshold;
  return condition.kind === "self-hp-below" ? below(actor) : allies.some(below);
}

function enemyTarget(
  state: CombatState,
  actor: CombatantState,
  enemies: readonly CombatantState[],
  eligible?: (enemy: CombatantState) => boolean,
): CombatantState | undefined {
  const source = tauntSource(state, actor);
  if (source !== undefined) return eligible?.(source) === false ? undefined : source;
  return enemies.find((enemy) => isPresent(enemy) && eligible?.(enemy) !== false);
}

function actionTarget(
  state: CombatState,
  actor: CombatantState,
  target: EquippedCombatAction["target"],
  allies: readonly CombatantState[],
  enemies: readonly CombatantState[],
  casting: ReadonlySet<CombatantId>,
): CombatantState | undefined {
  switch (target) {
    case "self":
      return actor;
    case "all-allies":
      return actor;
    case "enemy":
    case "all-enemies":
      return enemyTarget(state, actor, enemies);
    case "rear-enemy":
      return tauntSource(state, actor) ?? enemies.find((enemy) => isPresent(enemy) && enemy.position === "rear")
        ?? enemyTarget(state, actor, enemies);
    case "lowest-hp-ally":
      return lowestHp(allies, () => true);
    case "afflicted-ally":
      return lowestHp(allies, (ally) =>
        Array.from(ally.statuses.values()).some(
          ({ effect }) => effectPolarity(effect) === "harmful",
        ),
      );
    case "casting-enemy":
      return enemyTarget(state, actor, enemies, ({ id }) => casting.has(id));
  }
}

function completeSkill(
  state: CombatState,
  actor: CombatantState,
  targetId: CombatantId,
  action: EquippedCombatAction,
  intents: EffectIntent[],
): void {
  const target = state.actorsById.get(targetId);
  const [first, second] = state.teams;
  const targets = action.target === "all-enemies"
    ? (actor.side === first.side ? second.actors : first.actors).filter(isPresent)
    : action.target === "all-allies" ? combatAllies(state, actor).filter(isPresent)
    : target === undefined || !isPresent(target) ? [] : [target];
  const atMs = state.timeline.nowMs;
  const firstTarget = targets[0];
  if (firstTarget === undefined) {
    state.trace?.push({
      kind: "skill",
      stage: "fizzle",
      atMs,
      actorId: actor.id,
      targetId,
      skillId: action.skillId,
    });
    return;
  }
  state.trace?.push({
    kind: "skill",
    stage: "complete",
    atMs,
    actorId: actor.id,
    targetId: target !== undefined && targets.includes(target) ? targetId : firstTarget.id,
    skillId: action.skillId,
  });
  for (const recipient of targets) {
    for (const [index, effect] of action.rank.effects.entries()) {
      intents.push(prepareEffect(state, actor, recipient, effect, action.skillId, index));
    }
  }
}

export function useActionWindow(
  state: CombatState,
  actor: CombatantState,
  sequence: number,
  casting: ReadonlySet<CombatantId>,
  intents: EffectIntent[],
  readyAgain: Set<CombatantState>,
): void {
  if (actor.nextActionSequence !== sequence || actor.cast !== undefined) return;
  actor.nextActionSequence = undefined;
  delete actor.nextActionAtMs;
  actor.waitingForTarget = false;
  const now = state.timeline.nowMs;
  const stunned = stunnedUntil(actor);
  actor.waitingForStun = stunned > now;
  if (actor.waitingForStun) {
    scheduleActionWindow(state, actor, stunned - now);
    return;
  }

  const [first, second] = state.teams;
  const [allies, enemies] =
    actor.side === first.side ? [first.actors, second.actors] : [second.actors, first.actors];
  for (const action of actor.actions) {
    if (action.readyAtMs > now || !conditionMet(action.condition, actor, allies, enemies)) continue;
    const target = actionTarget(state, actor, action.target, allies, enemies, casting);
    if (target === undefined) continue;
    const manaCost = calculateManaCost(action.rank.manaCost, actor.stats.maxMp);
    if (manaCost > actor.mp) continue;
    actor.mp -= manaCost;
    actor.manaSpent += BigInt(manaCost);
    actor.skillsCast += 1;
    action.readyAtMs = cooldownReadyAt(state, actor, action.rank.cooldownMs);
    state.trace?.push({
      kind: "skill",
      stage: "start",
      atMs: now,
      actorId: actor.id,
      targetId: target.id,
      skillId: action.skillId,
      manaCost,
    });
    if (action.rank.castTimeMs > 0) {
      actor.cast = {
        action,
        targetId: target.id,
        completesAtMs: now + Math.min(action.rank.castTimeMs, state.cutoffMs - now),
        sequence: scheduleCombatEvent(state, action.rank.castTimeMs, {
          kind: "cast",
          actorId: actor.id,
        }),
      };
    } else {
      completeSkill(state, actor, target.id, action, intents);
      readyAgain.add(actor);
    }
    return;
  }

  const target = enemyTarget(state, actor, enemies);
  if (target !== undefined) intents.push(prepareDamage(state, actor, target, actor.power));
  else if (state.waves !== undefined) {
    parkActionWindow(state, actor);
    return;
  }
  readyAgain.add(actor);
}

export function completeCast(
  state: CombatState,
  actor: CombatantState,
  sequence: number,
  intents: EffectIntent[],
): boolean {
  const cast = actor.cast;
  if (cast?.sequence !== sequence) return false;
  actor.cast = undefined;
  completeSkill(state, actor, cast.targetId, cast.action, intents);
  return true;
}

export function prepareTrigger(
  state: CombatState,
  actor: CombatantState,
  targetId: CombatantId,
  index: number,
): EffectIntent | undefined {
  const target = state.actorsById.get(targetId);
  const trigger = actor.triggers[index];
  if (target === undefined || target.hp === 0 || trigger === undefined) return undefined;
  state.trace?.push({
    kind: "skill",
    stage: "trigger",
    atMs: state.timeline.nowMs,
    actorId: actor.id,
    targetId,
    skillId: trigger.skillId,
  });
  return prepareEffect(state, actor, target, trigger.rule.effect, trigger.skillId, 0);
}
