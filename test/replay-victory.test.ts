import { encounterRecord } from "../apps/api/src/activities/activity-runner.js";
import { expect, test } from "vitest";
import { fangDenRunner } from "../apps/api/src/activities/pve-runner.js";
import { mvpDungeonActivityRules, soloReferenceBuilds } from "../packages/game-content/src/index.js";
import { experienceForLevel } from "../packages/game-engine/src/index.js";
import type { ClassId, CombatPosition, PvePartyCharacter } from "../packages/game-types/src/index.js";

function member(classId: ClassId, position: CombatPosition, level = 6): PvePartyCharacter {
  const { weaponId, actions } = soloReferenceBuilds[classId];
  return {
    id: classId, classId, position, level, weaponId,
    experience: experienceForLevel(level, mvpDungeonActivityRules.experienceCurve),
    allocated: { strength: 0, intelligence: 0, vitality: 0, agility: 0, spirit: 0 },
    modifiers: [], resources: null,
    skillLoadout: { actions: actions.map((action) => ({ ...action, rank: 1 })), passives: [] },
  };
}

test("somente a vitória no chefe encerra a dungeon ao vivo e no replay", () => {
  const seed = "m3-dungeon";
  let checkpoint = fangDenRunner.start({
    seed, reserved: [], party: [member("warrior", "front"), member("mage", "middle"), member("archer", "rear")],
  });
  const stages = [];
  for (let fromMs = 0; fromMs < 600_000 && stages.length < 4; fromMs += 500) {
    const toMs = fromMs + 500;
    const batch = fangDenRunner.advance({ seed, checkpoint, fromMs, toMs, closing: false, reserved: [] });
    if (batch.lastEncounter) {
      const record = encounterRecord.parse(batch.lastEncounter);
      const scene = fangDenRunner.observe?.(checkpoint, toMs, []);
      if (scene?.phase !== "combat" || !scene.encounter.completed) throw new Error("Encontro ausente");
      const replay = fangDenRunner.replay?.(record);
      expect(replay?.dungeonCleared).toBe(scene.encounter.dungeonCleared);
      stages.push([record.stageIndex, record.outcome, replay?.dungeonCleared]);
      expect(fangDenRunner.replay?.({ ...record, stageIndex: undefined })?.dungeonCleared).toBeUndefined();
    }
    checkpoint = batch.checkpoint;
  }
  expect(stages).toEqual([[0,"victory",undefined], [1,"victory",undefined], [2,"victory",undefined], [3,"victory",true]]);
});
