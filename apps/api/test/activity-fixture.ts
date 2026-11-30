import { experimentalBalancedContent, experimentalBalancedRules, experimentalPveSolo } from "@medieval-rpg/game-content";
import { classIds, type PveSoloInput } from "@medieval-rpg/game-types";
import { z } from "zod";
import { advanceActivityEncounter } from "../src/activities/activity-encounter.js";
import type { SoloActivityRunner } from "../src/activities/activity-runner.js";

const fixtureCheckpoint = z.strictObject({
  id: z.uuidv7(),
  classId: z.enum(classIds),
  weaponId: z.string(),
  resources: z.strictObject({ hp: z.int().nonnegative(), mp: z.int().nonnegative() }),
  encounter: z.json().nullable(),
  encounterStartMs: z.int().nonnegative(),
});

export const fixtureItem = "training-material";
export const firstConsumptionAtMs = 50;
export const encounterSpacingMs = 149_999;

const rules = experimentalBalancedRules;
const content = experimentalBalancedContent;

export const fixtureRunner: SoloActivityRunner = {
  id: "activity-fixture-v1",
  versions: rules.versions,
  start({ character }) {
    const { hp, mp } = character.resources ?? { hp: 100_000, mp: 90 };
    return { id: character.id, classId: character.classId, weaponId: character.weaponId,
      resources: { hp, mp }, encounter: null, encounterStartMs: 0 };
  },
  advance({ checkpoint, seed, fromMs, toMs, closing, reserved }) {
    const state = fixtureCheckpoint.parse(checkpoint);
    let victories = 0n;
    const equipmentGrants: string[] = [];
    while (state.encounterStartMs < toMs || (closing && state.encounter !== null)) {
      const fixture = experimentalPveSolo.players[0];
      const input: PveSoloInput = {
        ...experimentalPveSolo,
        versions: rules.versions,
        seed: `${seed}:${state.encounterStartMs}`,
        players: [{
          ...fixture, id: state.id, classId: state.classId, resources: state.resources,
          secondaryStats: { ...fixture.secondaryStats, maxHp: 100_000 },
          build: { ...fixture.build, weaponId: state.weaponId, actions: state.classId === "mage" ? fixture.build.actions : [] },
        }],
      };
      const step = advanceActivityEncounter(state.encounter === null ? { input } : { checkpoint: state.encounter }, rules,
        content, toMs - state.encounterStartMs, closing, state.id);
      state.resources = step.resources;
      if (step.status === "in-progress") {
        state.encounter = z.json().parse(step.checkpoint);
        break;
      }
      state.encounter = null;
      if (step.status === "interrupted") break;
      if (step.result.outcome.kind === "victory" && step.result.outcome.winner === "players") {
        victories += 1n;
        if (state.encounterStartMs === 0) equipmentGrants.push("training-boots");
      }
      state.encounterStartMs += encounterSpacingMs;
    }
    // Excita a fronteira de persistência de consumo até a M2.05 definir o gatilho de jogo.
    const consumes = fromMs <= firstConsumptionAtMs && firstConsumptionAtMs < toMs
      && reserved.some(({ itemId, quantity }) => itemId === fixtureItem && quantity > 0n);
    return { checkpoint: state, resources: state.resources, experience: 3n * victories, gold: 2n * victories,
      loot: victories === 0n ? [] : [{ itemId: fixtureItem, quantity: victories }], equipmentGrants,
      consumed: consumes ? [{ itemId: fixtureItem, quantity: 1n }] : [] };
  },
};
