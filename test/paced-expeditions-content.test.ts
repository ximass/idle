import { describe, expect, test } from "vitest";
import {
  calibratedDungeonRules, calibratedLocations, calibratedSoloLocations, calibratedWaveExpeditionRules, calibratedWaveParameters,
  eldoriaOutskirts, fangDenClassGear, fangDenRooms, greenFieldsGear, hollowOakClearing, locationRewardBps, pacedContent, pacedLocationIds,
  paceMinimumLevels, paceRewardBps, pacedDungeonRules, pacedWaveCombatRules, pacedWaveExpeditionRules, roomPotionDropBps, roomRewardBps,
  wavePaceParameters, wavePaces,
} from "../packages/game-content/src/index.js";
import { validatePveActivityDefinition } from "../packages/game-engine/src/index.js";

// Etapa 3e: a calibração é uma versão nova de conteúdo; mudar um número aqui exige outra versão.

const rewards = (id: (typeof pacedLocationIds)[number], pace: (typeof wavePaces)[number]) =>
  calibratedLocations[id][pace].encounters.map(({ monsterId, experience, gold }) => `${monsterId} ${experience} ${gold.min}-${gold.max}`);

describe("fatores de recompensa da etapa 3e", () => {
  test("ficam congelados", () => {
    expect(locationRewardBps).toEqual({
      "green-fields": 11_350, "eldoria-outskirts": 10_400, "whispering-thicket": 10_500, "mist-hollow": 10_600,
    });
    expect(paceRewardBps).toEqual({ cautious: 9_200, normal: 10_000, aggressive: 11_300 });
    expect(paceMinimumLevels).toEqual({
      "green-fields": { cautious: 1, normal: 1, aggressive: 7 },
      "eldoria-outskirts": { cautious: 10, normal: 10, aggressive: 15 },
      "whispering-thicket": { cautious: 14, normal: 14, aggressive: 20 },
      "mist-hollow": { cautious: 17, normal: 17, aggressive: 22 },
    });
    expect([roomRewardBps, roomPotionDropBps]).toEqual([12_500, 5_000]);
    for (const value of [locationRewardBps, paceRewardBps, paceMinimumLevels, calibratedLocations, fangDenRooms]) {
      expect(Object.isFrozen(value)).toBe(true);
    }
  });

  test("XP e ouro por abate de cada localidade e ritmo", () => {
    expect(rewards("green-fields", "cautious")).toEqual(["wild-wolf 10 1-4", "wild-boar 17 2-4"]);
    expect(rewards("green-fields", "normal")).toEqual(["wild-wolf 11 1-4", "wild-boar 19 2-5"]);
    expect(rewards("green-fields", "aggressive")).toEqual(["wild-wolf 12 1-5", "wild-boar 21 2-6"]);
    expect(rewards("eldoria-outskirts", "normal")).toEqual(["forest-bear 25 5-10", "giant-spider 30 6-11", "veiled-weaver 64 12-21"]);
    expect(rewards("whispering-thicket", "normal")).toEqual(["bandit-lurker 36 7-14", "wandering-wisp 40 8-15", "outlaw-captain 81 18-28"]);
    expect(rewards("mist-hollow", "normal")).toEqual(["wandering-wisp 40 8-15", "bone-warden 46 11-17", "grieving-banshee 96 22-35"]);
  });

  test("os ritmos usam os parâmetros de ondas declarados, em versões de atividade próprias", () => {
    expect(calibratedWaveParameters.cautious).toEqual(wavePaceParameters.cautious);
    expect(calibratedWaveParameters.normal).toEqual(wavePaceParameters.normal);
    expect(calibratedWaveParameters.aggressive).toEqual(
      { waveCount: 4, minGroupSize: 2, maxGroupSize: 2, intervalMs: 8_000, approachMs: 2_500, maxAlive: 4, maxEngaged: 2 });
    for (const pace of wavePaces) {
      expect(calibratedWaveExpeditionRules[pace]).toEqual({
        ...pacedWaveExpeditionRules[pace], version: `pve-activity-0.1.0-experimental.17-${pace}`, waves: calibratedWaveParameters[pace],
      });
      for (const id of pacedLocationIds) {
        const location = calibratedLocations[id][pace];
        expect(location.minimumLevel).toBe(paceMinimumLevels[id][pace]);
        expect(() => validatePveActivityDefinition({
          rules: calibratedWaveExpeditionRules[pace], location, combatRules: pacedWaveCombatRules, content: pacedContent,
        })).not.toThrow();
      }
    }
    expect(calibratedSoloLocations.map(({ id }) => id)).toEqual([...pacedLocationIds, "hollow-oak-clearing"]);
    expect(calibratedSoloLocations.at(-1)).toBe(hollowOakClearing);
  });

  test("o Covil em salas é uma definição nova, com o ouro e as pilhas das salas recalculados", () => {
    expect(calibratedDungeonRules).toEqual({ ...pacedDungeonRules, version: "pve-dungeon-0.1.0-experimental.10" });
    const stages = [...fangDenRooms.stages, fangDenRooms.boss];
    expect(stages.map(({ gold }) => gold)).toEqual([{ min: 20, max: 34 }, { min: 26, max: 46 }, { min: 34, max: 54 }, { min: 100, max: 168 }]);
    expect(stages.map(({ room }) => room?.waves.map((wave) => wave.length))).toEqual([[3, 2], [3, 3], [3, 3], [3, 2]]);
    const before = [...fangDenClassGear.stages, fangDenClassGear.boss];
    stages.forEach((stage, index) => {
      // Equipamentos saem com as mesmas chances de antes.
      expect(stage.drops.filter(({ kind }) => kind === "equipment")).toEqual(before[index]?.drops.filter(({ kind }) => kind === "equipment"));
    });
    expect(() => validatePveActivityDefinition({
      rules: calibratedDungeonRules, location: fangDenRooms, combatRules: pacedWaveCombatRules, content: pacedContent,
    })).not.toThrow();
  });

  test("as definições anteriores não mudam", () => {
    expect(greenFieldsGear.encounters.map(({ experience, gold }) => [experience, gold.min, gold.max])).toEqual([[10, 1, 3], [16, 2, 5]]);
    expect(eldoriaOutskirts.encounters.map(({ experience }) => experience)).toEqual([24, 29, 62]);
    expect(fangDenClassGear.stages.map(({ gold }) => gold)).toEqual([{ min: 16, max: 27 }, { min: 21, max: 37 }, { min: 27, max: 43 }]);
    expect(fangDenClassGear.stages.every((stage) => stage.room === undefined)).toBe(true);
  });
});
