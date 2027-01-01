import {
  BPS_SCALE,
  type CombatAdvanceInput,
  type CombatAdvanceResult,
  type CombatCheckpointInput,
  type CombatContent,
  type CombatEvent,
  type CombatOutcome,
  type CombatPosition,
  type DiagnosticDuelInput,
  type GameRules,
  type PassiveRule,
  type SimulationInput,
  type SimulationOptions,
  type SimulationResult,
  type StatModifier,
} from "@medieval-rpg/game-types";
import {
  captureCheckpointInput,
  decodeCheckpointInput,
  readAutoPotion,
  readCheckpointInput,
  readSoloEncounterContinuity,
} from "./checkpoint-input.js";
import { completeCast, prepareTrigger, useActionWindow } from "./combat-actions.js";
import {
  captureCombatCheckpoint,
  readBoolean,
  readCombatCheckpoint,
  restoreCombatCheckpoint,
} from "./combat-checkpoint.js";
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
import { useAutoPotion } from "./combat-potions.js";
import {
  combatAllies,
  CombatEventLimitError,
  type CombatState,
  type CombatTrigger,
  type CombatantState,
  type EquippedCombatAction,
  refreshCombatantStats,
  scheduleAction,
  stunnedUntil,
  tauntSource,
  type TeamState,
} from "./combat-state.js";
import {
  basicEngineVersion,
  expandedSkillEngineVersion,
  skillEngineVersion,
  supportsAdvancedSkills,
  supportsEnemyCount,
  supportsWaves,
} from "./combat-versions.js";
import { advanceWaves, arriveEnemies, createWaveState, spawnWave } from "./combat-waves.js";
import { integer, NumericLimitError, requireValue, validateResidue } from "./numeric.js";
import { createRandomState } from "./random.js";
import { MANA_REGEN_RESIDUE_SCALE, regenerateMana } from "./resources.js";
import { createTimeline, takeNextTimelineBatch } from "./timeline.js";
import {
  assertCompatibleVersions,
  IncompatibleVersionsError,
  validateCombatContent,
} from "./validate-combat-data.js";

const defaultEventLimits = { maxEvents: 100_000, maxEventsPerInstant: 256 };
const positionPriority: Readonly<Record<CombatPosition, number>> = { front: 0, middle: 1, rear: 2 };

function compareCombatantIds(first: CombatantState, second: CombatantState): number {
  if (first.id === second.id) return 0;
  return first.id < second.id ? -1 : 1;
}

function createTeam(
  team: CombatFormation["teams"][number],
  content: CombatContent,
  skillsEnabled: boolean,
): TeamState {
  const actors = team.members.map<CombatantState>((snapshot) => {
    const baseStats = { ...snapshot.secondaryStats };
    const weapon = content.weapons.find(({ id }) => id === snapshot.build.weaponId);
    requireValue(weapon !== undefined, "build.weaponId", "arma desconhecida");

    const actions: EquippedCombatAction[] = [];
    const passives: StatModifier[] = [];
    const allyModifiers: StatModifier[] = [];
    const damageBonuses: Extract<PassiveRule, { kind: "damage-bonus" }>[] = [];
    const reductions: Extract<PassiveRule, { kind: "reduction" }>[] = [];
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
          switch (rule.kind) {
            case "stat-modifier": passives.push(rule.modifier); break;
            case "ally-stat-modifier": allyModifiers.push(rule.modifier); break;
            case "damage-bonus": damageBonuses.push(rule); break;
            case "reduction": reductions.push(rule); break;
            case "trigger": triggers.push({ skillId: skill.id, rule, readyAtMs: 0 }); break;
          }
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
      allyModifiers,
      damageBonuses,
      reductions,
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
      controlledMs: 0,
      presence: "engaged",
      arriveSequence: undefined,
      waitingForTarget: false,
    };
    return actor;
  });
  actors.sort(
    (first, second) =>
      positionPriority[first.position] - positionPriority[second.position] ||
      compareCombatantIds(first, second),
  );
  return { side: team.side, actors };
}

function advanceCombatTime(state: CombatState, nextMs: number): void {
  const elapsedMs = nextMs - state.timeline.nowMs;
  if (elapsedMs === 0) return;
  for (const actor of state.actors) {
    if (actor.hp === 0) continue;
    if (
      state.measureControl &&
      (stunnedUntil(actor) > state.timeline.nowMs || tauntSource(state, actor) !== undefined)
    ) {
      actor.controlledMs += elapsedMs;
    }
    if (actor.mp === actor.stats.maxMp) continue;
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
  const player = state.continuingPlayer;
  const remaining = (readyAtMs: number) => Math.max(0, readyAtMs - state.timeline.nowMs);
  return {
    status: "completed",
    versions: state.versions,
    outcome,
    durationMs: state.timeline.nowMs,
    finalResources: state.actors.map(({ id, hp, mp }) => ({ combatantId: id, hp, mp })),
    ...(state.autoPotion === undefined ? {} : { potionsUsed: state.autoPotion.used.toString() }),
    ...(state.waves === undefined ? {} : { defeated: [...state.waves.defeated] }),
    ...(player === undefined ? {} : {
      continuity: {
        manaResidue: player.manaResidue.toString(),
        // Uma janela à espera de alvo já está pronta no próximo trecho.
        nextActionMs: player.waitingForTarget ? 0
          : player.nextActionAtMs === undefined ? null : remaining(player.nextActionAtMs),
        actionsMs: player.actions.map(({ readyAtMs }) => remaining(readyAtMs)),
        triggersMs: player.triggers.map(({ readyAtMs }) => remaining(readyAtMs)),
      },
    }),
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
        ...(state.measureControl ? { controlledMs: actor.controlledMs } : {}),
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

function startCombat(state: CombatState): CombatOutcome | undefined {
  const initialOutcome = eliminationAt(state.teams);
  if (initialOutcome === undefined) {
    for (const actor of state.actors) scheduleAction(state, actor, actor.nextActionAtMs);
    if (state.waves !== undefined) spawnWave(state, state.waves);
  }
  return initialOutcome;
}

function runCombat(state: CombatState, untilMs: number): CombatOutcome | undefined {
  if (untilMs > 0 && state.timeline.nowMs === 0 && state.autoPotion !== undefined) {
    for (const actor of state.teams[0].actors) useAutoPotion(state, actor);
  }
  while (true) {
    // O segmento limita a leitura da fila. Os agendamentos usam o prazo do encontro.
    const step = takeNextTimelineBatch(state.timeline, untilMs);
    if (step.status === "event-limit") {
      throw new CombatEventLimitError(`${step.limit}: limite excedido em ${step.atMs} ms`);
    }
    advanceCombatTime(state, step.timeline.nowMs);
    state.timeline = step.timeline;
    if (step.status === "cutoff") return undefined;

    const dirtyStats = new Set<CombatantState>();
    for (const { payload, sequence } of step.events) {
      if (payload.kind !== "expire") continue;
      const actor = state.actorsById.get(payload.actorId);
      if (actor !== undefined && expireStatus(state, actor, payload.statusKey, sequence))
        dirtyStats.add(actor);
    }
    for (const actor of dirtyStats) refreshCombatantStats(actor, state.rules, combatAllies(state, actor));

    // Chegadas precedem as ações do mesmo instante. O evento `wave` só cria o instante em que a onda vence.
    if (state.waves !== undefined) {
      arriveEnemies(state, step.events.flatMap(({ payload, sequence }) => {
        const actor = payload.kind === "arrive" ? state.actorsById.get(payload.actorId) : undefined;
        return actor === undefined ? [] : [{ actor, sequence }];
      }));
    }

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
      if (outcome !== undefined) {
        const player = state.continuingPlayer;
        if (player !== undefined && readyAgain.has(player)) scheduleAction(state, player);
        return outcome;
      }
    }
    advanceWaves(state);
    for (const actor of readyAgain) scheduleAction(state, actor);
  }
}

function createCombatState<Input extends SimulationInput | DiagnosticDuelInput>(
  input: Input,
  rules: GameRules,
  content: CombatContent,
  options: SimulationOptions,
  getFormation: (input: Input) => CombatFormation,
): CombatState {
  assertCompatibleVersions(input.versions, rules.versions);
  const { engineVersion } = rules.versions;
  const advancedSkills = supportsAdvancedSkills(engineVersion);
  const skillsEnabled = advancedSkills || engineVersion === skillEngineVersion || engineVersion === expandedSkillEngineVersion;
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
  if (options.trace !== undefined) readBoolean(options.trace, "trace");
  if (options.measureControl !== undefined) readBoolean(options.measureControl, "measureControl");
  const timeline = createTimeline<CombatEvent>(
    options.eventLimits === undefined ? defaultEventLimits : options.eventLimits,
  );
  const formation = getFormation(input);
  validateCombatFormation(formation, content);
  if (!supportsEnemyCount(engineVersion) && formation.teams.some(({ members }) =>
    members.some(({ build }) => build.actions.some(({ condition }) => condition.kind === "enemies-at-least")))) {
    throw new IncompatibleVersionsError("condition: versão do motor sem contagem de inimigos");
  }
  let autoPotion: CombatState["autoPotion"];
  if ("mode" in input && (input.mode === "pve-solo" || input.mode === "pve-trio") && input.autoPotion !== undefined) {
    const potion = readAutoPotion(input.autoPotion);
    autoPotion = { ...potion, budget: input.consumables.find(({ itemId }) => itemId === potion.itemId)?.quantity ?? 0n, used: 0n };
  }
  const [firstTeam, secondTeam] = formation.teams;
  const first = createTeam(firstTeam, content, skillsEnabled);
  const second = createTeam(secondTeam, content, skillsEnabled);
  for (const team of [first, second]) {
    // A arena começa com todos vivos antes de calcular as auras.
    if (formation.startFull) for (const actor of team.actors) actor.hp = actor.baseStats.maxHp;
    const hasAura = team.actors.some(({ allyModifiers }) => allyModifiers.length > 0);
    for (const actor of team.actors) {
      if (hasAura || actor.passives.length > 0) refreshCombatantStats(actor, rules, team.actors);
      if (formation.startFull) {
        actor.hp = actor.stats.maxHp;
        actor.mp = actor.stats.maxMp;
      }
    }
  }
  const plan = "waves" in input ? input.waves : undefined;
  if (plan !== undefined && !supportsWaves(engineVersion)) {
    throw new IncompatibleVersionsError("waves: versão do motor sem ondas");
  }
  const waves = plan === undefined || !("enemies" in input)
    ? undefined
    : createWaveState(plan, input.enemies.map(({ id }) => id), second.actors);
  const actors = [...first.actors, ...second.actors].sort(compareCombatantIds);
  const continuity = "mode" in input && input.mode === "pve-solo" ? input.continuity : undefined;
  const continuingPlayer = continuity === undefined ? undefined : first.actors[0];
  if (continuingPlayer !== undefined && continuity !== null && continuity !== undefined) {
    const { manaResidue, nextActionMs, actionsMs, triggersMs } = readSoloEncounterContinuity(continuity);
    const residue = BigInt(manaResidue);
    validateResidue(residue, MANA_REGEN_RESIDUE_SCALE, "continuity.manaResidue");
    if (continuingPlayer.mp < continuingPlayer.stats.maxMp) continuingPlayer.manaResidue = residue;
    requireValue(actionsMs.length === continuingPlayer.actions.length && triggersMs.length === continuingPlayer.triggers.length,
      "cooldowns", "quantidade incompatível com a build");
    for (const [index, action] of continuingPlayer.actions.entries()) {
      action.readyAtMs = integer(actionsMs[index], "cooldowns.actionsMs", 0, action.rank.cooldownMs);
    }
    for (const [index, trigger] of continuingPlayer.triggers.entries()) {
      trigger.readyAtMs = integer(triggersMs[index], "cooldowns.triggersMs", 0, trigger.rule.cooldownMs);
    }
    if (nextActionMs !== null) continuingPlayer.nextActionAtMs = nextActionMs;
  }
  return {
    teams: [first, second],
    actors,
    cutoffMs,
    random,
    timeline,
    rules,
    skillsEnabled,
    advancedSkills,
    actorsById: new Map(actors.map((actor) => [actor.id, actor])),
    measureControl: skillsEnabled && options.measureControl === true,
    continuingPlayer,
    ...(autoPotion === undefined ? {} : { autoPotion }),
    ...(waves === undefined ? {} : { waves }),
    versions: {
      engineVersion,
      contentVersion: content.contentVersion,
      schemaVersion: input.versions.schemaVersion,
    },
    trace: options.trace ? [] : undefined,
  };
}

type SimulationFailure = Extract<SimulationResult, { status: "technical-failure" }>;

function execute<Prepared, Result>(
  prepare: () => Prepared,
  run: (prepared: Prepared) => Result,
): Result | SimulationFailure {
  let prepared: Prepared;
  try {
    prepared = prepare();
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
    return run(prepared);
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

function simulateToEnd(state: CombatState): SimulationResult {
  const outcome = startCombat(state) ?? runCombat(state, state.cutoffMs) ?? { kind: "draw" };
  return finish(state, outcome);
}

export function simulate(
  input: SimulationInput,
  rules: GameRules,
  content: CombatContent,
  options: SimulationOptions = {},
): SimulationResult {
  return execute(
    () => createCombatState(input, rules, content, options, getSimulationFormation),
    simulateToEnd,
  );
}

export function simulateDiagnosticDuel(
  input: DiagnosticDuelInput,
  rules: GameRules,
  content: CombatContent,
  options: SimulationOptions = {},
): SimulationResult {
  return execute(
    () => createCombatState(input, rules, content, options, getDuelFormation),
    simulateToEnd,
  );
}

function getAdvanceFormation(input: CombatAdvanceInput): CombatFormation {
  return input.mode === "diagnostic-duel" ? getDuelFormation(input) : getSimulationFormation(input);
}

interface CombatAdvanceOptions extends SimulationOptions {
  /** Deixa o empate por prazo no próximo segmento se o corte cair exatamente no prazo do encontro. */
  readonly deferTimeoutAtCutoff?: boolean;
}

function runSegment(
  state: CombatState,
  initialInput: CombatCheckpointInput,
  requestedMs: number,
  deferTimeoutAtCutoff: boolean,
): CombatAdvanceResult {
  const untilMs = Math.min(requestedMs, state.cutoffMs);
  const outcome = runCombat(state, untilMs);
  const timedOut = untilMs === state.cutoffMs && (!deferTimeoutAtCutoff || requestedMs > untilMs);
  if (outcome !== undefined || timedOut) {
    return finish(state, outcome ?? { kind: "draw" });
  }
  return {
    status: "in-progress",
    checkpoint: captureCombatCheckpoint(initialInput, state),
    ...(state.trace === undefined ? {} : { trace: state.trace }),
  };
}

/** Inicia o combate e processa eventos anteriores ao corte virtual solicitado. */
export function advanceCombat(
  input: CombatAdvanceInput,
  rules: GameRules,
  content: CombatContent,
  untilMs: number,
  options: CombatAdvanceOptions = {},
): CombatAdvanceResult {
  return execute(
    () => {
      const state = createCombatState(input, rules, content, options, getAdvanceFormation);
      return { state, initialInput: captureCheckpointInput(input), requestedMs: integer(untilMs, "untilMs") };
    },
    ({ state, initialInput, requestedMs }) => {
      const outcome = startCombat(state);
      return outcome === undefined
        ? runSegment(state, initialInput, requestedMs, options.deferTimeoutAtCutoff === true)
        : finish(state, outcome);
    },
  );
}

/** Retoma um checkpoint JSON. O trace, quando solicitado, contém os eventos deste segmento. */
export function resumeCombat(
  checkpoint: unknown,
  rules: GameRules,
  content: CombatContent,
  untilMs?: number,
  options: Pick<CombatAdvanceOptions, "trace" | "deferTimeoutAtCutoff"> = {},
): CombatAdvanceResult {
  return execute(
    () => {
      const saved = readCombatCheckpoint(checkpoint);
      const initialInput = readCheckpointInput(saved.initialInput);
      const measureControl = readBoolean(saved.measureControl, "checkpoint.measureControl");
      const { trace } = options;
      const state = createCombatState(
        decodeCheckpointInput(initialInput),
        rules,
        content,
        { measureControl, ...(trace === undefined ? {} : { trace }) },
        getAdvanceFormation,
      );
      requireValue(
        measureControl === state.measureControl,
        "checkpoint.measureControl",
        "motor incompatível com a medição de controle",
      );
      restoreCombatCheckpoint(state, saved, options.deferTimeoutAtCutoff === true);
      requireValue(eliminationAt(state.teams) === undefined, "checkpoint", "combate já encerrado");
      const requestedMs = integer(untilMs === undefined ? state.cutoffMs : untilMs, "untilMs", state.timeline.nowMs);
      return { state, initialInput, requestedMs };
    },
    ({ state, initialInput, requestedMs }) =>
      runSegment(state, initialInput, requestedMs, untilMs !== undefined && options.deferTimeoutAtCutoff === true),
  );
}
