import type { PvpMatchDefinition } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { mvpGearArenaTraining } from "./mvp-gear.js";

const hourMs = 60 * 60 * 1_000;

export const rankedArenaPolicy = freezeFixture({
  initialRating: 1_500,
  eloK: 32,
  eloScale: 400,
  maxRatingGap: 200,
  /** O trio de maior poder pode ter até 150% do poder do menor. */
  maxPowerRatioBps: 15_000,
  maxAttempts: 12,
  attemptIntervalMs: 2 * hourMs,
  defenseLimit: 24,
  defenseWindowMs: 24 * hourMs,
  rematchIntervalMs: 2 * hourMs,
});

/** Perfil experimental da M4.04. A escala de dano vale igualmente para os dois trios. */
export const mvpRankedArena = freezeFixture<PvpMatchDefinition>({
  ...mvpGearArenaTraining,
  rules: { ...mvpGearArenaTraining.rules, version: "pvp-ranked-0.1.0-experimental.1" },
  combatRules: {
    ...mvpGearArenaTraining.combatRules,
    versions: { ...mvpGearArenaTraining.combatRules.versions, engineVersion: "0.1.0-experimental.7" },
    damageDealtBps: 2_500,
  },
});
