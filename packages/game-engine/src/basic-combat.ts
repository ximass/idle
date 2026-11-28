import {
  BPS_SCALE,
  type CombatContent,
  type CombatOutcome,
  type CombatPosition,
  type DiagnosticDuelInput,
  type GameRules,
  type SimulationInput,
  type SimulationOptions,
  type SimulationResult,
  type StatModifier,
} from "@medieval-rpg/game-types";
import { completeCast, prepareTrigger, useActionWindow } from "./combat-actions.js";
import {
  applyEffectBatch,
  type EffectIntent,
  expireStatus,
  prepareTick,
} from "./combat-effects.js";
import {
  type CombatFormation,
  getDuelFormation,
  getSimulationFormation,
  validateCombatFormation,
} from "./combat-input.js";
import { resolveElimination } from "./combat-outcome.js";
import {
  type CombatEvent,
  CombatEventLimitError,
  type CombatState,
  type CombatTrigger,
  type CombatantState,
  type EquippedCombatAction,
  refreshCombatantStats,
  scheduleAction,
  type TeamState,
} from "./combat-state.js";
import { integer, NumericLimitError, requireValue } from "./numeric.js";
import { createRandomState } from "./random.js";
import { regenerateMana } from "./resources.js";
import { createTimeline, takeNextTimelineBatch } from "./timeline.js";
import {
  assertCompatibleVersions,
  IncompatibleVersionsError,
  validateCombatContent,
} from "./validate-combat-data.js";

const basicEngineVersion = "0.1.0-experimental.3";
const skillEngineVersion = "0.1.0-experimental.4";
const defaultEventLimits = { maxEvents: 100_000, maxEventsPerInstant: 256 };
const positionPriority: Readonly<Record<CombatPosition, number>> = { front: 0, middle: 1, rear: 2 };

function compareCombatantIds(first: CombatantState, second: CombatantState): number {
  if (first.id === second.id) return 0;
  return first.id < second.id ? -1 : 1;
}

function createTeam(
  team: CombatFormation["teams"][number],
  startFull: boolean,
  content: CombatContent,
  rules: GameRules,
  skillsEnabled: boolean,
): TeamState {
  const actors = team.members.map<CombatantState>((snapshot) => {
    const baseStats = { ...snapshot.secondaryStats };
    const weapon = content.weapons.find(({ id }) => id === snapshot.build.weaponId);
    requireValue(weapon !== undefined, "build.weaponId", "arma desconhecida");

    const actions: EquippedCombatAction[] = [];
    const passives: StatModifier[] = [];
    const triggers: CombatTrigger[] = [];
    if (skillsEnabled) {
      for (const equipped of snapshot.build.actions) {
        const skill = content.skills.find(({ id }) => id === equipped.skillId);
        requireValue(
          skill !== undefined && skill.kind !== "passive",
          "build.actions",
          "ação desconhecida",
        );
        const rank = skill.ranks[equipped.rank - 1];
        requireValue(rank !== undefined, "build.actions", "rank ausente");
        actions.push({
          skillId: skill.id,
          target: skill.target,
          rank,
          condition: equipped.condition,
          readyAtMs: 0,
        });
      }
      for (const equipped of snapshot.build.passives) {
        const skill = content.skills.find(({ id }) => id === equipped.skillId);
        requireValue(skill?.kind === "passive", "build.passives", "passiva desconhecida");
        const rank = skill.ranks[equipped.rank - 1];
        requireValue(rank !== undefined, "build.passives", "rank ausente");
        for (const rule of rank.rules) {
          if (rule.kind === "stat-modifier") passives.push(rule.modifier);
          else triggers.push({ skillId: skill.id, rule, readyAtMs: 0 });
        }
      }
    }

    const actor: CombatantState = {
      id: snapshot.id,
      side: team.side,
      position: snapshot.position,
      primary: { ...snapshot.primaryStats },
      baseStats,
      stats: baseStats,
      weapon,
      power: {
        damageType: weapon.basicDamageType,
        flatDamage: weapon.baseDamage,
        powerMultiplierBps: BPS_SCALE,
      },
      actions,
      passives,
      triggers,
      statuses: new Map(),
      damageResidues: new Map(),
      healResidues: new Map(),
      hp: snapshot.resources.hp + 0,
      mp: snapshot.resources.mp + 0,
      manaResidue: 0n,
      nextActionSequence: undefined,
      waitingForStun: false,
      cast: undefined,
      lastControlAtMs: undefined,
      resistanceBps: 0,
      basicAttacks: 0,
      hits: 0,
      criticalHits: 0,
      blocks: 0,
      damageDealt: 0n,
      damageReceived: 0n,
      skillsCast: 0,
      manaSpent: 0n,
      healingDone: 0n,
      overheal: 0n,
      damageAbsorbed: 0n,
    };
    if (passives.length > 0) refreshCombatantStats(actor, rules);
    if (startFull) {
      actor.hp = actor.stats.maxHp;
      actor.mp = actor.stats.maxMp + 0;
    }
    return actor;
  });
  actors.sort(
    (first, second) =>
      positionPriority[first.position] - positionPriority[second.position] ||
      compareCombatantIds(first, second),
  );
  return { side: team.side, actors };
}

function regenerateLivingMana(actors: readonly CombatantState[], elapsedMs: number): void {
  if (elapsedMs === 0) return;
  for (const actor of actors) {
    if (actor.hp === 0 || actor.mp === actor.stats.maxMp) continue;
    const mana = regenerateMana(actor.mp, actor.stats, elapsedMs, actor.manaResidue);
    actor.mp = mana.mp;
    actor.manaResidue = mana.residue;
  }
}

function eliminationAt([first, second]: CombatState["teams"]): CombatOutcome | undefined {
  return resolveElimination(
    { side: first.side, hasSurvivors: first.actors.some(({ hp }) => hp > 0) },
    { side: second.side, hasSurvivors: second.actors.some(({ hp }) => hp > 0) },
  );
}

function finish(state: CombatState, outcome: CombatOutcome): SimulationResult {
  return {
    status: "completed",
    versions: state.versions,
    outcome,
    durationMs: state.timeline.nowMs,
    finalResources: state.actors.map(({ id, hp, mp }) => ({ combatantId: id, hp, mp })),
    metrics: {
      processedEvents: state.timeline.processedEvents,
      combatants: state.actors.map((actor) => ({
        combatantId: actor.id,
        basicAttacks: actor.basicAttacks,
        hits: actor.hits,
        criticalHits: actor.criticalHits,
        blocks: actor.blocks,
        damageDealt: actor.damageDealt.toString(),
        damageReceived: actor.damageReceived.toString(),
        ...(state.skillsEnabled
          ? {
              skillsCast: actor.skillsCast,
              manaSpent: actor.manaSpent.toString(),
              healingDone: actor.healingDone.toString(),
              overheal: actor.overheal.toString(),
              damageAbsorbed: actor.damageAbsorbed.toString(),
            }
          : {}),
      })),
    },
    ...(state.trace === undefined ? {} : { trace: state.trace }),
  };
}

function runCombat(state: CombatState): SimulationResult {
  const initialOutcome = eliminationAt(state.teams);
  if (initialOutcome !== undefined) return finish(state, initialOutcome);
  for (const actor of state.actors) scheduleAction(state, actor);

  while (true) {
    const step = takeNextTimelineBatch(state.timeline, state.cutoffMs);
    if (step.status === "event-limit") {
      return {
        status: "technical-failure",
        reason: "event-limit",
        message: `${step.limit}: limite excedido em ${step.atMs} ms`,
      };
    }
    regenerateLivingMana(state.actors, step.timeline.nowMs - state.timeline.nowMs);
    state.timeline = step.timeline;
    if (step.status === "cutoff") return finish(state, { kind: "draw" });

    const dirtyStats = new Set<CombatantState>();
    for (const { payload, sequence } of step.events) {
      if (payload.kind !== "expire") continue;
      const actor = state.actorsById.get(payload.actorId);
      if (actor !== undefined && expireStatus(state, actor, payload.statusKey, sequence))
        dirtyStats.add(actor);
    }
    for (const actor of dirtyStats) refreshCombatantStats(actor, state.rules);

    const casting = new Set(
      state.actors
        .filter(({ cast }) => cast !== undefined && cast.completesAtMs > state.timeline.nowMs)
        .map(({ id }) => id),
    );
    const readyAgain = new Set<CombatantState>();
    const intents: EffectIntent[] = [];
    for (const { payload, sequence } of step.events) {
      const actor = state.actorsById.get(payload.actorId);
      if (actor === undefined || actor.hp === 0) continue;
      switch (payload.kind) {
        case "action":
          useActionWindow(state, actor, sequence, casting, intents, readyAgain);
          break;
        case "cast":
          if (completeCast(state, actor, sequence, intents)) readyAgain.add(actor);
          break;
        case "tick": {
          const intent = prepareTick(state, actor, payload.statusKey, sequence);
          if (intent !== undefined) intents.push(intent);
          break;
        }
        case "trigger": {
          const intent = prepareTrigger(state, actor, payload.targetId, payload.index);
          if (intent !== undefined) intents.push(intent);
          break;
        }
      }
    }

    applyEffectBatch(state, intents, readyAgain);
    if (state.timeline.pending[0]?.atMs !== state.timeline.nowMs) {
      const outcome = eliminationAt(state.teams);
      if (outcome !== undefined) return finish(state, outcome);
    }
    for (const actor of readyAgain) scheduleAction(state, actor);
  }
}

function execute<Input extends SimulationInput | DiagnosticDuelInput>(
  input: Input,
  rules: GameRules,
  content: CombatContent,
  options: SimulationOptions,
  getFormation: (input: Input) => CombatFormation,
): SimulationResult {
  let state: CombatState;
  try {
    assertCompatibleVersions(input.versions, rules.versions);
    const { engineVersion } = rules.versions;
    const skillsEnabled = engineVersion === skillEngineVersion;
    if (!skillsEnabled && engineVersion !== basicEngineVersion) {
      throw new IncompatibleVersionsError("engineVersion: versão incompatível");
    }
    assertCompatibleVersions(rules.versions, {
      engineVersion,
      contentVersion: content.contentVersion,
      schemaVersion: 1,
    });
    requireValue(
      !skillsEnabled || rules.skillCombat !== undefined,
      "skillCombat",
      "esperadas regras de habilidades",
    );
    validateCombatContent(content, rules);
    const cutoffMs = integer(input.maxDurationMs, "maxDurationMs", 1);
    const random = createRandomState(input.seed, "combat");
    requireValue(
      options.trace === undefined || typeof options.trace === "boolean",
      "trace",
      "esperado booleano",
    );
    const timeline = createTimeline<CombatEvent>(
      options.eventLimits === undefined ? defaultEventLimits : options.eventLimits,
    );
    const formation = getFormation(input);
    validateCombatFormation(formation, content);
    const first = createTeam(
      formation.teams[0],
      formation.startFull,
      content,
      rules,
      skillsEnabled,
    );
    const second = createTeam(
      formation.teams[1],
      formation.startFull,
      content,
      rules,
      skillsEnabled,
    );
    const actors = [...first.actors, ...second.actors].sort(compareCombatantIds);
    state = {
      teams: [first, second],
      actors,
      cutoffMs,
      random,
      timeline,
      rules,
      skillsEnabled,
      actorsById: new Map(actors.map((actor) => [actor.id, actor])),
      versions: {
        engineVersion,
        contentVersion: content.contentVersion,
        schemaVersion: input.versions.schemaVersion,
      },
      trace: options.trace ? [] : undefined,
    };
  } catch (error) {
    if (error instanceof IncompatibleVersionsError) {
      return {
        status: "technical-failure",
        reason: "incompatible-versions",
        message: error.message,
      };
    }
    if (error instanceof NumericLimitError) {
      return { status: "technical-failure", reason: "numeric-limit", message: error.message };
    }
    if (error instanceof RangeError) {
      return { status: "technical-failure", reason: "invalid-input", message: error.message };
    }
    if (error instanceof TypeError) {
      return {
        status: "technical-failure",
        reason: "invalid-input",
        message: "estrutura de entrada inválida",
      };
    }
    throw error;
  }

  try {
    return runCombat(state);
  } catch (error) {
    if (error instanceof CombatEventLimitError) {
      return { status: "technical-failure", reason: "event-limit", message: error.message };
    }
    if (error instanceof NumericLimitError) {
      return { status: "technical-failure", reason: "numeric-limit", message: error.message };
    }
    throw error;
  }
}

export function simulate(
  input: SimulationInput,
  rules: GameRules,
  content: CombatContent,
  options: SimulationOptions = {},
): SimulationResult {
  return execute(input, rules, content, options, getSimulationFormation);
}

export function simulateDiagnosticDuel(
  input: DiagnosticDuelInput,
  rules: GameRules,
  content: CombatContent,
  options: SimulationOptions = {},
): SimulationResult {
  return execute(input, rules, content, options, getDuelFormation);
}
