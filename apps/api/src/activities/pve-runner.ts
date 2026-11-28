import { greenFields, verticalSliceActivityRules, verticalSliceContent, verticalSliceRules } from "@medieval-rpg/game-content";
import {
  advancePveActivity, type PveActivityDefinition, simulate, startPveActivity, validatePveActivityDefinition,
} from "@medieval-rpg/game-engine";
import { type CombatTraceEvent, PVE_ACTIVITY_SCHEMA_VERSION } from "@medieval-rpg/game-types";
import { z } from "zod";
import type { ActivityRunner, EncounterRecord, EncounterReplay } from "./activity-runner.js";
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
function replayEncounter(definition: PveActivityDefinition, record: EncounterRecord): EncounterReplay {
  // O JSON vem do banco: valida a estrutura antes de entregá-lo ao motor, que revalida o conteúdo.
  const input = readEncounterInput(record.input);
  const result = simulate(input, definition.combatRules, definition.content, { trace: true });
  if (result.status !== "completed") throw new Error("Replay sem resultado.");
  const outcome = result.outcome.kind === "draw" ? "draw" : result.outcome.winner === "players" ? "victory" : "defeat";
  if (result.durationMs !== record.durationMs || outcome !== record.outcome) throw new Error("Replay divergente.");
  const combatants = [
    ...input.players.map((player) => ({ ...player, side: "player" as const })),
    ...input.enemies.map((enemy) => ({ ...enemy, side: "enemy" as const })),
  ].map((entry) => ({
    id: entry.id, side: entry.side,
    classId: entry.kind === "character" ? entry.classId : null,
    monsterId: entry.kind === "monster" ? entry.monsterId : null,
    level: entry.level, maxHp: entry.secondaryStats.maxHp, maxMp: entry.secondaryStats.maxMp,
    hp: entry.resources.hp, mp: entry.resources.mp,
  }));
  return { combatants, events: (result.trace ?? []).flatMap(publicEvent) };
}

const position = z.looseObject({ seed: z.string(), processedMs: z.int().nonnegative() });

/** Executor de PvE solo de uma localidade, identificado pela localidade e pela versão das regras. */
export function createPveRunner(definition: PveActivityDefinition): ActivityRunner {
  validatePveActivityDefinition(definition);
  const { location, rules, combatRules } = definition;
  return {
    id: `pve-solo:${location.id}:${rules.version}`,
    versions: { ...combatRules.versions, schemaVersion: PVE_ACTIVITY_SCHEMA_VERSION },
    locationId: location.id,
    minimumLevel: location.minimumLevel,
    reservableItems: [rules.potion.itemId],
    start: ({ character, seed, reserved }) => startPveActivity({ character, seed, reserved }, definition),
    replay: (record) => replayEncounter(definition, record),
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
