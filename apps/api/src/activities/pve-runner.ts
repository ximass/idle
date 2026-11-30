import type { LiveActivityScene } from "@medieval-rpg/contracts";
import {
  expeditionActivityRules, greenFields, mvpExpeditionActivityRules, mvpExpeditionContent, mvpExpeditionRules,
  soloReferenceActivityRules, soloReferenceContent, soloReferenceRules,
  verticalSliceActivityRules, verticalSliceContent, verticalSliceRules,
} from "@medieval-rpg/game-content";
import {
  advanceCombat, advancePveActivity, type PveActivityDefinition, simulate, startPveActivity, validatePveActivityDefinition,
} from "@medieval-rpg/game-engine";
import { type CombatTraceEvent, type PveSoloInput, PVE_ACTIVITY_SCHEMA_VERSION } from "@medieval-rpg/game-types";
import { z } from "zod";
import type { ActivityRunner, ActivityStack, EncounterRecord, EncounterReplay } from "./activity-runner.js";
import { readEncounterInput } from "./pve-encounter-input.js";

function publicEvent(event: CombatTraceEvent): EncounterReplay["events"][number][] {
  switch (event.kind) {
    case "basic-attack":
    case "skill-damage":
      return [{
        kind: "attack", atMs: event.atMs, sourceId: event.attackerId, targetId: event.targetId,
        hit: event.hit, critical: event.critical, blocked: event.blocked, damage: event.effectiveDamage,
      }];
    case "heal":
      return [{ kind: "heal", atMs: event.atMs, sourceId: event.sourceId, targetId: event.targetId, amount: event.effectiveHealing }];
    case "knockout":
      return [{ kind: "knockout", atMs: event.atMs, combatantId: event.combatantId }];
    default:
      return [];
  }
}

/** Reproduz o encontro gravado e confere duração e desfecho antes de expor os eventos. */
function replayEncounter(definition: PveActivityDefinition, input: PveSoloInput, record: Pick<EncounterRecord, "durationMs" | "outcome">) {
  const result = simulate(input, definition.combatRules, definition.content, { trace: true });
  if (result.status !== "completed") throw new Error("Replay sem resultado.");
  const outcome = result.outcome.kind === "draw" ? "draw" : result.outcome.winner === "players" ? "victory" : "defeat";
  if (result.durationMs !== record.durationMs || outcome !== record.outcome) throw new Error("Replay divergente.");
  return { combatants: publicCombatants(input), events: (result.trace ?? []).flatMap(publicEvent) };
}

function publicCombatants(input: PveSoloInput) {
  return [
    ...input.players.map((player) => ({ ...player, side: "player" as const })),
    ...input.enemies.map((enemy) => ({ ...enemy, side: "enemy" as const })),
  ].map((entry) => ({
    id: entry.id, side: entry.side,
    classId: entry.kind === "character" ? entry.classId : null,
    monsterId: entry.kind === "monster" ? entry.monsterId : null,
    level: entry.level, maxHp: entry.secondaryStats.maxHp, maxMp: entry.secondaryStats.maxMp,
    hp: entry.resources.hp, mp: entry.resources.mp,
  }));
}

const sceneCheckpoint = z.object({
  processedMs: z.int().nonnegative(),
  phase: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("ready") }),
    z.object({ kind: z.literal("ended") }),
    z.object({ kind: z.enum(["recovering", "searching"]), untilMs: z.int().nonnegative() }),
    z.object({
      kind: z.literal("fighting"), startedAtMs: z.int().nonnegative(), encounterIndex: z.int().nonnegative(),
      monsterId: z.string(), combat: z.object({ initialInput: z.unknown() }),
    }),
  ]),
});

function observeEncounter(
  definition: PveActivityDefinition, checkpoint: unknown, toMs: number, reserved: readonly ActivityStack[],
): LiveActivityScene {
  const { processedMs } = position.parse(checkpoint);
  const batch = toMs > processedMs ? advancePveActivity(checkpoint, definition, { untilMs: toMs, closing: false, reserved }) : null;
  const { phase } = sceneCheckpoint.parse(batch?.checkpoint ?? checkpoint);
  if (phase.kind === "ended") return { phase: "finished" };
  // Deixa o golpe final visível por uma atualização antes de passar à busca ou ao descanso.
  const last = batch?.lastEncounter;
  if (last && toMs - (last.startedAtMs + last.durationMs) < 1_600 && phase.kind !== "fighting") {
    const { input, encounterIndex, monsterId, startedAtMs, durationMs } = last;
    return { phase: "combat", encounter: { encounterIndex, monsterId, startedAtMs, durationMs,
      ...replayEncounter(definition, input, last) } };
  }
  if (phase.kind !== "fighting") {
    if (phase.kind === "ready") return { phase: "searching", remainingMs: 0 };
    return { phase: phase.kind, remainingMs: Math.max(0, phase.untilMs - toMs) };
  }
  const input = readEncounterInput(phase.combat.initialInput);
  const durationMs = toMs - phase.startedAtMs;
  const result = advanceCombat(input, definition.combatRules, definition.content, durationMs, {
    trace: true, deferTimeoutAtCutoff: definition.rules.termination === "death-or-supplies",
  });
  if (result.status !== "in-progress") throw new Error("Encontro divergente.");
  return { phase: "combat", encounter: { encounterIndex: phase.encounterIndex, monsterId: phase.monsterId,
    startedAtMs: phase.startedAtMs, durationMs, combatants: publicCombatants(input), events: (result.trace ?? []).flatMap(publicEvent) } };
}

const position = z.looseObject({ seed: z.string(), processedMs: z.int().nonnegative() });

/** Executor de PvE solo de uma localidade, identificado pela localidade e pela versão das regras. */
export function createPveRunner(definition: PveActivityDefinition): ActivityRunner {
  validatePveActivityDefinition(definition);
  const { location, rules, combatRules } = definition;
  return {
    id: `pve-solo:${location.id}:${rules.version}`,
    versions: { ...combatRules.versions, schemaVersion: PVE_ACTIVITY_SCHEMA_VERSION },
    continuous: rules.termination === "death-or-supplies",
    ...(rules.characterSkills ? { characterSkills: true } : {}),
    locationId: location.id,
    minimumLevel: location.minimumLevel,
    reservableItems: [rules.potion.itemId],
    start: ({ character, seed, reserved }) => startPveActivity({ character, seed, reserved }, definition),
    observe: (checkpoint, toMs, reserved) => observeEncounter(definition, checkpoint, toMs, reserved),
    replay: (record) => replayEncounter(definition, readEncounterInput(record.input), record),
    advance({ checkpoint, seed, fromMs, toMs, closing, reserved }) {
      const saved = position.parse(checkpoint);
      if (saved.seed !== seed || saved.processedMs !== fromMs) throw new Error("Checkpoint fora da posição liquidada.");
      const batch = advancePveActivity(checkpoint, definition, { untilMs: toMs, closing, reserved });
      return {
        checkpoint: batch.checkpoint,
        resources: batch.resources,
        experience: batch.experience,
        gold: batch.gold,
        loot: [...batch.loot],
        equipmentGrants: [...batch.equipmentGrants],
        consumed: [...batch.consumed],
        level: batch.level,
        totals: batch.totals,
        lastEncounter: batch.lastEncounter,
        ...(batch.endedAtMs === null ? {} : { endedAtMs: batch.endedAtMs }),
        ...(batch.endReason === undefined ? {} : { endReason: batch.endReason }),
      };
    },
  };
}

export const greenFieldsRunner = createPveRunner({
  rules: verticalSliceActivityRules,
  location: greenFields,
  combatRules: verticalSliceRules,
  content: verticalSliceContent,
});

export const greenFieldsExpeditionRunner = createPveRunner({
  rules: expeditionActivityRules,
  location: greenFields,
  combatRules: verticalSliceRules,
  content: verticalSliceContent,
});

export const greenFieldsSkillExpeditionRunner = createPveRunner({
  rules: mvpExpeditionActivityRules,
  location: greenFields,
  combatRules: mvpExpeditionRules,
  content: mvpExpeditionContent,
});

export const greenFieldsSoloReferenceRunner = createPveRunner({
  rules: soloReferenceActivityRules,
  location: greenFields,
  combatRules: soloReferenceRules,
  content: soloReferenceContent,
});
