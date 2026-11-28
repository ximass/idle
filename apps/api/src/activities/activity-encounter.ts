import { advanceCombat, resumeCombat } from "@medieval-rpg/game-engine";
import type { CombatContent, GameRules, PveSoloInput } from "@medieval-rpg/game-types";
import { simulationFailure } from "./activity-runner.js";

export function advanceActivityEncounter(
  encounter: { input: PveSoloInput } | { checkpoint: unknown }, rules: GameRules, content: CombatContent,
  untilMs: number, closing: boolean, characterId: string,
) {
  const result = "input" in encounter
    ? advanceCombat(encounter.input, rules, content, untilMs)
    : resumeCombat(encounter.checkpoint, rules, content, untilMs);
  if (result.status === "technical-failure") throw simulationFailure();
  const characters = result.status === "completed" ? result.finalResources : result.checkpoint.combatants;
  const character = characters.find(({ combatantId }) => combatantId === characterId);
  if (character === undefined) throw simulationFailure();
  const resources = { hp: character.hp, mp: character.mp };
  if (result.status === "completed") return { status: result.status, result, resources } as const;
  if (closing) return { status: "interrupted", resources } as const;
  return { status: result.status, checkpoint: result.checkpoint, resources } as const;
}
