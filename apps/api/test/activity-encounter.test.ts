import { experimentalBalancedContent, experimentalBalancedRules, experimentalPveSolo } from "@medieval-rpg/game-content";
import { simulate } from "@medieval-rpg/game-engine";
import { expect, test } from "vitest";
import { advanceActivityEncounter } from "../src/activities/activity-encounter.js";

test("um desfecho no instante do corte não recompensa o encontro interrompido", () => {
  const rules = experimentalBalancedRules;
  const content = experimentalBalancedContent;
  const input = { ...experimentalPveSolo, versions: rules.versions };
  const characterId = input.players[0].id;
  const integral = simulate(input, rules, content);
  if (integral.status !== "completed") throw new Error("Combate de teste inválido.");
  expect(integral.outcome).toEqual({ kind: "victory", winner: "players" });
  const paused = advanceActivityEncounter({ input }, rules, content, integral.durationMs, false, characterId);
  if (paused.status !== "in-progress") throw new Error("O desfecho deveria estar pendente no corte.");

  const encounter = { checkpoint: paused.checkpoint };
  expect(advanceActivityEncounter(encounter, rules, content, integral.durationMs, true, characterId))
    .toEqual({ status: "interrupted", resources: paused.resources });
  expect(advanceActivityEncounter(encounter, rules, content, integral.durationMs + 1, true, characterId))
    .toMatchObject({ status: "completed", result: { outcome: integral.outcome } });
});
