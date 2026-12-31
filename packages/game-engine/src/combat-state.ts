import type {
  ActionSkillDefinition,
  AutoPotion,
  ActionSkillRankDefinition,
  CombatantId,
  CombatEvent,
  CombatPosition,
  CombatSide,
  CombatTraceEvent,
  GameRules,
  PassiveRule,
  PrimaryStats,
  RandomState,
  SecondaryStats,
  SkillCondition,
  SkillId,
  StatModifier,
  TimedEffect,
  TimelineSnapshot,
  VersionRef,
  WavePlan,
  WeaponProfile,
} from "@medieval-rpg/game-types";
import { applySnapshotModifiers } from "./attributes.js";
import { calculateBasicAttackIntervalMs, type DamagePower } from "./damage.js";
import { safeNumber } from "./numeric.js";
import { reconcileCombatResources } from "./resources.js";
import { cancelTimelineEvent, scheduleTimelineEvent } from "./timeline.js";

export interface EquippedCombatAction {
  readonly skillId: SkillId;
  readonly target: ActionSkillDefinition["target"];
  readonly rank: ActionSkillRankDefinition;
  readonly condition: SkillCondition;
  readyAtMs: number;
}

export interface CombatTrigger {
  readonly skillId: SkillId;
  readonly rule: Extract<PassiveRule, { readonly kind: "trigger" }>;
  readyAtMs: number;
}

export interface ActiveCast {
  readonly action: EquippedCombatAction;
  readonly targetId: CombatantId;
  readonly completesAtMs: number;
  readonly sequence: number | undefined;
}

export interface StatusInstance {
  readonly key: string;
  readonly sourceId: CombatantId;
  readonly skillId: SkillId;
  readonly effectIndex: number;
  readonly stackIndex: number;
  readonly effect: TimedEffect;
  readonly expiresAtMs: number;
  readonly expiresSequence: number | undefined;
  tickSequence: number | undefined;
  barrierRemaining: number;
}

/** Sem ondas, todos ficam `engaged` desde o início. */
export type Presence = "pending" | "approaching" | "waiting" | "engaged";

export interface WaveState {
  readonly plan: WavePlan;
  readonly members: readonly (readonly CombatantState[])[];
  readonly queue: readonly CombatantState[];
  readonly spawnTimesMs: number[];
  timerSequence: number | undefined;
  readonly defeated: CombatantId[];
}

export interface CombatantState {
  readonly id: CombatantId;
  readonly side: CombatSide;
  readonly position: CombatPosition;
  readonly primary: PrimaryStats;
  readonly baseStats: SecondaryStats;
  readonly weapon: WeaponProfile;
  readonly power: DamagePower & { readonly damageType: WeaponProfile["basicDamageType"] };
  readonly actions: readonly EquippedCombatAction[];
  readonly passives: readonly StatModifier[];
  readonly allyModifiers: readonly StatModifier[];
  readonly damageBonuses: readonly Extract<PassiveRule, { readonly kind: "damage-bonus" }>[];
  readonly reductions: readonly Extract<PassiveRule, { readonly kind: "reduction" }>[];
  readonly triggers: readonly CombatTrigger[];
  readonly statuses: Map<string, StatusInstance>;
  readonly damageResidues: Map<CombatantId, bigint>;
  readonly healResidues: Map<CombatantId, bigint>;
  stats: SecondaryStats;
  hp: number;
  mp: number;
  manaResidue: bigint;
  nextActionSequence: number | undefined;
  nextActionAtMs?: number;
  waitingForStun: boolean;
  cast: ActiveCast | undefined;
  lastControlAtMs: number | undefined;
  resistanceBps: number;
  basicAttacks: number;
  hits: number;
  criticalHits: number;
  blocks: number;
  damageDealt: bigint;
  damageReceived: bigint;
  skillsCast: number;
  manaSpent: bigint;
  healingDone: bigint;
  overheal: bigint;
  damageAbsorbed: bigint;
  controlledMs: number;
  presence: Presence;
  arriveSequence: number | undefined;
  waitingForTarget: boolean;
}

export interface TeamState {
  readonly side: CombatSide;
  readonly actors: readonly CombatantState[];
}

export interface CombatState {
  readonly teams: readonly [TeamState, TeamState];
  readonly actors: readonly CombatantState[];
  readonly actorsById: ReadonlyMap<CombatantId, CombatantState>;
  readonly versions: VersionRef;
  readonly cutoffMs: number;
  readonly trace: CombatTraceEvent[] | undefined;
  readonly rules: GameRules;
  readonly skillsEnabled: boolean;
  readonly advancedSkills: boolean;
  readonly measureControl: boolean;
  readonly continuingPlayer: CombatantState | undefined;
  readonly autoPotion?: AutoPotion & { readonly budget: bigint; used: bigint };
  readonly waves?: WaveState;
  timeline: TimelineSnapshot<CombatEvent>;
  random: RandomState;
}

export class CombatEventLimitError extends RangeError {}

/** Só quem chegou ao campo, e está vivo, pode ser alvo. */
export function isPresent({ hp, presence }: CombatantState): boolean {
  return hp > 0 && (presence === "engaged" || presence === "waiting");
}

export function combatStatusKey(sourceId: CombatantId, skillId: SkillId, index: number, stackIndex = 0): string {
  return JSON.stringify(stackIndex === 0 ? [sourceId, skillId, index] : [sourceId, skillId, index, stackIndex]);
}

export function scheduleCombatEvent(
  state: CombatState,
  delayMs: number,
  event: CombatEvent,
): number | undefined {
  if (delayMs >= state.cutoffMs - state.timeline.nowMs) return undefined;
  const { timeline } = state;
  if (delayMs === 0) {
    const firstFuture = timeline.pending.findIndex(({ atMs }) => atMs > timeline.nowMs);
    const pendingNow = firstFuture === -1 ? timeline.pending.length : firstFuture;
    if (pendingNow >= timeline.limits.maxEvents - timeline.processedEvents) {
      throw new CombatEventLimitError(`maxEvents: limite excedido em ${timeline.nowMs} ms`);
    }
    if (pendingNow >= timeline.limits.maxEventsPerInstant - timeline.eventsAtCurrentMs) {
      throw new CombatEventLimitError(
        `maxEventsPerInstant: limite excedido em ${timeline.nowMs} ms`,
      );
    }
  }
  const scheduled = scheduleTimelineEvent(timeline, timeline.nowMs + delayMs, event);
  state.timeline = scheduled.timeline;
  return scheduled.sequence;
}

export function cancelCombatEvent(state: CombatState, sequence: number | undefined): void {
  if (sequence !== undefined) state.timeline = cancelTimelineEvent(state.timeline, sequence);
}

export function stunnedUntil(actor: CombatantState): number {
  let until = 0;
  for (const status of actor.statuses.values()) {
    if (status.effect.kind === "control" && status.effect.control === "stun") {
      until = Math.max(until, status.expiresAtMs);
    }
  }
  return until;
}

export function tauntSource(state: CombatState, actor: CombatantState): CombatantState | undefined {
  for (const { effect, sourceId } of actor.statuses.values()) {
    if (effect.kind !== "control" || effect.control !== "taunt") continue;
    const source = state.actorsById.get(sourceId);
    if (source !== undefined && source.hp > 0 && source.side !== actor.side) return source;
  }
  return undefined;
}

export function cooldownReadyAt(state: CombatState, actor: CombatantState, delayMs: number): number {
  const now = state.timeline.nowMs;
  return actor === state.continuingPlayer
    ? safeNumber(BigInt(now) + BigInt(delayMs), "cooldown")
    : now + Math.min(delayMs, state.cutoffMs - now);
}

export function scheduleActionWindow(state: CombatState, actor: CombatantState, delayMs: number): void {
  if (actor === state.continuingPlayer) actor.nextActionAtMs = cooldownReadyAt(state, actor, delayMs);
  actor.nextActionSequence = scheduleCombatEvent(state, delayMs, { kind: "action", actorId: actor.id });
}

export function scheduleAction(state: CombatState, actor: CombatantState, remainingMs?: number): void {
  if (actor.hp === 0 || actor.presence !== "engaged" || actor.cast !== undefined || actor.nextActionSequence !== undefined) return;
  const interval = remainingMs ?? calculateBasicAttackIntervalMs(
    actor.weapon.baseAttackIntervalMs,
    actor.stats.attackSpeedBonusBps,
    state.rules.minBasicAttackIntervalMs,
  );
  scheduleActionWindow(state, actor, interval);
}

export function combatAllies(state: CombatState, actor: CombatantState): readonly CombatantState[] {
  const [first, second] = state.teams;
  return actor.side === first.side ? first.actors : second.actors;
}

export function refreshCombatantStats(
  actor: CombatantState,
  rules: GameRules,
  allies: readonly CombatantState[] = [],
): void {
  const temporary: StatModifier[] = [];
  for (const { effect } of actor.statuses.values()) {
    if (effect.kind === "modifier") temporary.push(effect.modifier);
  }
  actor.stats = applySnapshotModifiers(
    actor.primary,
    actor.baseStats,
    rules,
    allies.length === 0 ? actor.passives : [
      ...actor.passives,
      ...allies.flatMap((ally) => ally.hp > 0 ? ally.allyModifiers : []),
    ],
    temporary,
  );
  const resources = reconcileCombatResources(actor, actor.stats);
  actor.hp = resources.hp;
  actor.mp = resources.mp;
  if (actor.mp === actor.stats.maxMp) actor.manaResidue = 0n;
}
