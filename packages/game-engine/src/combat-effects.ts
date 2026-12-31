import {
  BPS_SCALE,
  type DamageType,
  type DirectEffect,
  type EffectDefinition,
  type EffectPolarity,
  type SkillId,
  type TimedEffect,
} from "@medieval-rpg/game-types";
import { combatReductionBps, damageBonusBps } from "./combat-adjustments.js";
import { useAutoPotion } from "./combat-potions.js";
import {
  cancelCombatEvent,
  combatAllies,
  combatStatusKey,
  cooldownReadyAt,
  type CombatState,
  type CombatantState,
  refreshCombatantStats,
  scheduleActionWindow,
  scheduleCombatEvent,
  type StatusInstance,
  stunnedUntil,
} from "./combat-state.js";
import { type DamagePower, type DamageResult, resolveDamage } from "./damage.js";
import { bpsScale, safeNumber } from "./numeric.js";
import { nextRandomInt } from "./random.js";

interface EffectActors {
  readonly source: CombatantState;
  readonly target: CombatantState;
}

type DamageIntent = EffectActors & {
  readonly kind: "damage";
  readonly damageType: DamageType;
  readonly skillId: SkillId | undefined;
  readonly damage: DamageResult;
};

export type EffectIntent =
  | DamageIntent
  | (EffectActors & { readonly skillId: SkillId } & (
        | { readonly kind: "heal"; readonly amount: number }
        | {
            readonly kind: "status";
            readonly effect: Exclude<EffectDefinition, DirectEffect>;
            readonly index: number;
            readonly controlReductionBps: number;
          }
      ));

export function prepareDamage(
  state: CombatState,
  source: CombatantState,
  target: CombatantState,
  power: DamagePower,
  skillId?: SkillId,
  periodic = false,
): DamageIntent {
  let rolls = { hit: 0, critical: 0, block: 0 };
  if (power.damageType !== "true") {
    const hit = nextRandomInt(state.random, BPS_SCALE);
    const critical = nextRandomInt(hit.state, BPS_SCALE);
    const block = nextRandomInt(critical.state, BPS_SCALE);
    rolls = { hit: hit.value, critical: critical.value, block: block.value };
    state.random = block.state;
  }
  const damage = resolveDamage(
    power,
    source.stats,
    target.stats,
    rolls,
    state.rules,
    source.damageResidues.get(target.id),
    state.advancedSkills ? {
      bonusBps: damageBonusBps(source, power.tag),
      reductionBps: combatReductionBps(state, target, "damage-taken", periodic),
    } : undefined,
  );
  source.damageResidues.set(target.id, damage.residue);
  return { kind: "damage", source, target, damageType: power.damageType, skillId, damage };
}

export function prepareEffect(
  state: CombatState,
  source: CombatantState,
  target: CombatantState,
  effect: EffectDefinition,
  skillId: SkillId,
  index: number,
  periodic = false,
): EffectIntent {
  if (effect.kind === "damage") return prepareDamage(state, source, target, effect, skillId, periodic);
  if (effect.kind === "heal") {
    const base =
      BigInt(effect.flatHealing) * bpsScale +
      BigInt(source.stats.healingPower) * BigInt(effect.powerMultiplierBps);
    const healing = state.advancedSkills
      ? base * BigInt(BPS_SCALE - combatReductionBps(state, target, "healing-received"))
      : base;
    const scale = state.advancedSkills ? bpsScale ** 2n : bpsScale;
    const scaled = healing + (source.healResidues.get(target.id) ?? 0n);
    source.healResidues.set(target.id, scaled % scale);
    return {
      kind: "heal",
      source,
      target,
      skillId,
      amount: safeNumber(scaled / scale, "healing"),
    };
  }
  const controlReductionBps = effect.kind === "control" && state.advancedSkills
    ? combatReductionBps(state, target, "control-duration") : 0;
  return { kind: "status", source, target, skillId, effect, index, controlReductionBps };
}

export function effectPolarity(effect: TimedEffect): EffectPolarity {
  if (effect.kind === "modifier") return effect.polarity;
  if (effect.kind === "reduction") return effect.reduction.appliesTo === "healing-received" ? "harmful" : "beneficial";
  return effect.kind === "control" ||
    (effect.kind === "periodic" && effect.effect.kind === "damage")
    ? "harmful"
    : "beneficial";
}

function removeStatus(
  state: CombatState,
  target: CombatantState,
  status: StatusInstance,
  change: "expired" | "dispelled" | "replaced" | "depleted",
): void {
  cancelCombatEvent(state, status.tickSequence);
  cancelCombatEvent(state, status.expiresSequence);
  target.statuses.delete(status.key);
  state.trace?.push({
    kind: "status",
    change,
    atMs: state.timeline.nowMs,
    sourceId: status.sourceId,
    targetId: target.id,
    skillId: status.skillId,
    effect: status.effect.kind,
  });
}

export function expireStatus(
  state: CombatState,
  actor: CombatantState,
  key: string,
  sequence: number,
): boolean {
  const status = actor.statuses.get(key);
  if (status === undefined || status.expiresSequence !== sequence) return false;
  removeStatus(state, actor, status, "expired");
  return status.effect.kind === "modifier";
}

function scheduleTick(state: CombatState, actor: CombatantState, status: StatusInstance): void {
  if (
    status.effect.kind === "periodic" &&
    status.effect.tickEveryMs < status.expiresAtMs - state.timeline.nowMs
  ) {
    status.tickSequence = scheduleCombatEvent(state, status.effect.tickEveryMs, {
      kind: "tick",
      actorId: actor.id,
      statusKey: status.key,
    });
  }
}

export function prepareTick(
  state: CombatState,
  target: CombatantState,
  key: string,
  sequence: number,
): EffectIntent | undefined {
  const status = target.statuses.get(key);
  if (status?.effect.kind !== "periodic" || status.tickSequence !== sequence) return undefined;
  const source = state.actorsById.get(status.sourceId);
  if (source === undefined) return undefined;
  status.tickSequence = undefined;
  scheduleTick(state, target, status);
  return prepareEffect(state, source, target, status.effect.effect, status.skillId, 0, true);
}

function controlDuration(
  state: CombatState, target: CombatantState, baseMs: number, reductionBps: number,
): number {
  const resistance = state.rules.skillCombat?.controlResistance;
  if (resistance === undefined) return baseMs;
  const now = state.timeline.nowMs;
  if (
    target.lastControlAtMs === undefined ||
    now - target.lastControlAtMs >= resistance.resetAfterMs
  ) {
    target.resistanceBps = 0;
  }
  const resisted = BigInt(baseMs) * BigInt(BPS_SCALE - target.resistanceBps);
  const duration = safeNumber(state.advancedSkills
    ? resisted * BigInt(BPS_SCALE - reductionBps) / (bpsScale ** 2n)
    : resisted / bpsScale, "controlDurationMs");
  target.lastControlAtMs = now;
  target.resistanceBps = Math.min(resistance.maxBps, target.resistanceBps + resistance.stepBps);
  return duration;
}

function interruptCast(
  state: CombatState,
  target: CombatantState,
  readyAgain: Set<CombatantState>,
): void {
  const cast = target.cast;
  if (cast === undefined) return;
  cancelCombatEvent(state, cast.sequence);
  target.cast = undefined;
  readyAgain.add(target);
  state.trace?.push({
    kind: "skill",
    stage: "interrupted",
    atMs: state.timeline.nowMs,
    actorId: target.id,
    targetId: cast.targetId,
    skillId: cast.action.skillId,
  });
}

function periodicStackIndex(
  { source, target, skillId, index }: EffectActors & { readonly skillId: SkillId; readonly index: number },
  maxStacks: number,
): number {
  let earliest: StatusInstance | undefined;
  for (let slot = 0; slot < maxStacks; slot += 1) {
    const current = target.statuses.get(combatStatusKey(source.id, skillId, index, slot));
    if (current === undefined) return slot;
    if (earliest === undefined || current.expiresAtMs < earliest.expiresAtMs) earliest = current;
  }
  return earliest?.stackIndex ?? 0;
}

function applyStatus(
  state: CombatState,
  intent: Extract<EffectIntent, { kind: "status" }>,
  effect: TimedEffect,
): boolean {
  const { source, target, skillId, index } = intent;
  const now = state.timeline.nowMs;
  const durationMs =
    effect.kind === "control"
      ? controlDuration(state, target, effect.durationMs, intent.controlReductionBps)
      : effect.durationMs;
  if (durationMs === 0) {
    state.trace?.push({
      kind: "status",
      change: "resisted",
      atMs: now,
      sourceId: source.id,
      targetId: target.id,
      skillId,
      effect: effect.kind,
      durationMs,
    });
    return false;
  }

  const stackIndex = effect.kind === "periodic" && effect.maxStacks !== undefined
    ? periodicStackIndex(intent, effect.maxStacks) : 0;
  const key = combatStatusKey(source.id, skillId, index, stackIndex);
  const previous = target.statuses.get(key);
  if (previous !== undefined) removeStatus(state, target, previous, "replaced");
  const status: StatusInstance = {
    key,
    sourceId: source.id,
    skillId,
    effectIndex: index,
    stackIndex,
    effect,
    expiresAtMs: now + Math.min(durationMs, state.cutoffMs - now),
    expiresSequence: scheduleCombatEvent(state, durationMs, {
      kind: "expire",
      actorId: target.id,
      statusKey: key,
    }),
    tickSequence: undefined,
    barrierRemaining: effect.kind === "barrier" ? effect.amount : 0,
  };
  target.statuses.set(key, status);
  scheduleTick(state, target, status);
  state.trace?.push({
    kind: "status",
    change: "applied",
    atMs: now,
    sourceId: source.id,
    targetId: target.id,
    skillId,
    effect: effect.kind,
    durationMs,
  });
  return true;
}

function applyDamage(state: CombatState, intent: DamageIntent): void {
  const { source, target, damage, damageType, skillId } = intent;
  let remaining = damage.amount;
  for (const status of target.statuses.values()) {
    if (remaining === 0) break;
    if (status.effect.kind !== "barrier") continue;
    const absorbed = Math.min(remaining, status.barrierRemaining);
    status.barrierRemaining -= absorbed;
    remaining -= absorbed;
    if (status.barrierRemaining === 0) removeStatus(state, target, status, "depleted");
  }
  const absorbedDamage = damage.amount - remaining;
  const effectiveDamage = Math.min(target.hp, remaining);
  target.hp -= effectiveDamage;
  source.hits += Number(damage.hit);
  source.criticalHits += Number(damage.critical);
  target.blocks += Number(damage.blocked);
  source.damageDealt += BigInt(effectiveDamage);
  target.damageReceived += BigInt(effectiveDamage);
  target.damageAbsorbed += BigInt(absorbedDamage);
  if (skillId === undefined) source.basicAttacks += 1;
  if (state.trace === undefined) return;
  const trace = {
    atMs: state.timeline.nowMs,
    attackerId: source.id,
    targetId: target.id,
    damageType,
    hit: damage.hit,
    critical: damage.critical,
    blocked: damage.blocked,
    resolvedDamage: damage.amount,
    effectiveDamage,
  };
  if (skillId !== undefined) {
    state.trace.push({ kind: "skill-damage", ...trace, skillId, absorbedDamage });
  } else {
    state.trace.push({
      kind: "basic-attack",
      ...trace,
      damageType: source.power.damageType,
      ...(absorbedDamage > 0 ? { absorbedDamage } : {}),
    });
  }
}

function knockout(state: CombatState, actor: CombatantState): void {
  cancelCombatEvent(state, actor.nextActionSequence);
  cancelCombatEvent(state, actor.cast?.sequence);
  actor.nextActionSequence = undefined;
  delete actor.nextActionAtMs;
  actor.cast = undefined;
  actor.waitingForTarget = false;
  if (state.teams[1].actors.includes(actor)) state.waves?.defeated.push(actor.id);
  let removedModifier = false;
  for (const status of actor.statuses.values()) {
    cancelCombatEvent(state, status.expiresSequence);
    cancelCombatEvent(state, status.tickSequence);
    if (status.effect.kind === "modifier") removedModifier = true;
  }
  actor.statuses.clear();
  if (removedModifier) refreshCombatantStats(actor, state.rules, combatAllies(state, actor));
  state.trace?.push({ kind: "knockout", atMs: state.timeline.nowMs, combatantId: actor.id });
}

function scheduleTriggers(
  state: CombatState,
  { source, target, damage, skillId }: DamageIntent,
): void {
  if (skillId !== undefined || !damage.hit || source.hp === 0) return;
  const now = state.timeline.nowMs;
  for (const [index, trigger] of source.triggers.entries()) {
    const recipient = trigger.rule.target === "self" ? source : target;
    if (recipient.hp === 0 || trigger.readyAtMs > now) continue;
    scheduleCombatEvent(state, 0, {
      kind: "trigger",
      actorId: source.id,
      targetId: recipient.id,
      index,
    });
    trigger.readyAtMs = cooldownReadyAt(state, source, trigger.rule.cooldownMs);
  }
}

/** Os efeitos do lote já foram preparados a partir dos mesmos HP e atributos. */
export function applyEffectBatch(
  state: CombatState,
  intents: readonly EffectIntent[],
  readyAgain: Set<CombatantState>,
): void {
  const now = state.timeline.nowMs;
  const damaged = new Set<CombatantState>();
  const dirtyStats = new Set<CombatantState>();
  const dirtyStun = new Set<CombatantState>();
  for (const intent of intents) {
    if (intent.kind !== "damage") continue;
    const previousHp = intent.target.hp;
    applyDamage(state, intent);
    if (intent.target.hp === 0) damaged.add(intent.target);
    else if (intent.target.hp < previousHp) useAutoPotion(state, intent.target);
  }
  for (const intent of intents) {
    if (intent.kind !== "heal") continue;
    const { source, target, amount, skillId } = intent;
    const effectiveHealing = Math.min(amount, target.stats.maxHp - target.hp);
    const overheal = amount - effectiveHealing;
    target.hp += effectiveHealing;
    source.healingDone += BigInt(effectiveHealing);
    source.overheal += BigInt(overheal);
    state.trace?.push({
      kind: "heal",
      atMs: now,
      sourceId: source.id,
      targetId: target.id,
      skillId,
      effectiveHealing,
      overheal,
    });
  }
  for (const intent of intents) {
    if (intent.kind !== "status" || intent.target.hp === 0) continue;
    const { target, effect } = intent;
    if (effect.kind === "interrupt") interruptCast(state, target, readyAgain);
    if (effect.kind !== "dispel") continue;
    let remaining = effect.maxEffects;
    for (const status of target.statuses.values()) {
      if (effectPolarity(status.effect) !== effect.polarity) continue;
      removeStatus(state, target, status, "dispelled");
      if (status.effect.kind === "modifier") dirtyStats.add(target);
      if (status.effect.kind === "control" && status.effect.control === "stun")
        dirtyStun.add(target);
      remaining -= 1;
      if (remaining === 0) break;
    }
  }
  for (const intent of intents) {
    if (intent.kind !== "status" || intent.target.hp === 0) continue;
    const { target, effect } = intent;
    if (
      effect.kind === "dispel" ||
      effect.kind === "interrupt" ||
      !applyStatus(state, intent, effect)
    )
      continue;
    if (effect.kind === "modifier") dirtyStats.add(target);
    if (effect.kind === "control" && effect.control === "stun") {
      interruptCast(state, target, readyAgain);
      dirtyStun.add(target);
    }
  }
  for (const actor of damaged) {
    if (actor.hp > 0) continue;
    if (actor.allyModifiers.length > 0) {
      for (const ally of combatAllies(state, actor)) dirtyStats.add(ally);
    }
  }
  for (const actor of dirtyStats) refreshCombatantStats(actor, state.rules, combatAllies(state, actor));
  for (const actor of damaged) if (actor.hp === 0) knockout(state, actor);
  for (const actor of dirtyStun) {
    if (!actor.waitingForStun || actor.hp === 0) continue;
    cancelCombatEvent(state, actor.nextActionSequence);
    scheduleActionWindow(state, actor, Math.max(0, stunnedUntil(actor) - now));
  }
  for (const intent of intents) if (intent.kind === "damage") scheduleTriggers(state, intent);
}
