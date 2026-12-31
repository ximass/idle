import {
  classGearContent, classGearRules, currentContent, economyFlowOf, pacedArenaTraining, pacedContent,
  pacedDungeonRules, pacedExpeditionRules, pacedRankedArena, pacedRules, pacedWaveCombatRules, pacedWaveExpeditionRules,
  pacedWeaponIntervalsMs, pacedWorldCatalog, waveExpeditionRules, wavePaces, worldContent,
} from "../packages/game-content/src/index.js";
import { validateCombatContent, validateWorldCatalog } from "../packages/game-engine/src/index.js";
import { describe, expect, test } from "vitest";

const intervalOf = (content: typeof pacedContent, id: string) => content.weapons.find((weapon) => weapon.id === id)?.baseAttackIntervalMs;

describe("intervalos de armas de D-347", () => {
  test("a versão nova muda só os intervalos aprovados, todos múltiplos de 50 ms", () => {
    expect(pacedContent.contentVersion).toBe("0.1.0-experimental.14");
    for (const [id, interval] of Object.entries(pacedWeaponIntervalsMs)) {
      expect(interval % 50, id).toBe(0);
      expect(intervalOf(pacedContent, id), id).toBe(interval);
    }
    const restored = pacedContent.weapons.map((weapon) => ({
      ...weapon, baseAttackIntervalMs: intervalOf(worldContent, weapon.id) ?? 0,
    }));
    expect({ ...pacedContent, contentVersion: worldContent.contentVersion, weapons: restored }).toEqual(worldContent);
  });

  test("as versões publicadas mantêm os intervalos anteriores", () => {
    const published = {
      "acolyte-mace": 2_000, "iron-mace": 2_100, "pilgrim-staff": 2_000, "oathkeeper-mace": 1_950, "hunter-bow": 1_850,
      "oakheart-longbow": 1_800, "steel-dagger": 1_500, "fang-stiletto": 1_400,
    };
    expect(Object.keys(published)).toEqual(Object.keys(pacedWeaponIntervalsMs));
    for (const [id, interval] of Object.entries(published)) {
      expect(intervalOf(classGearContent, id), id).toBe(interval);
      expect(intervalOf(worldContent, id), id).toBe(interval);
    }
  });

  test("as definições exportadas usam o conteúdo novo, com versões de atividade próprias", () => {
    for (const rules of [pacedRules, pacedWaveCombatRules, pacedRankedArena.combatRules]) {
      expect(() => validateCombatContent(pacedContent, rules)).not.toThrow();
    }
    expect({ ...pacedRules, versions: classGearRules.versions }).toEqual(classGearRules);
    expect(pacedArenaTraining.content).toBe(pacedContent);
    expect(pacedRankedArena.content).toBe(pacedContent);
    expect(() => validateWorldCatalog(pacedWorldCatalog, pacedContent, currentContent.locations)).not.toThrow();

    const versions = [pacedExpeditionRules, pacedDungeonRules, ...wavePaces.map((pace) => pacedWaveExpeditionRules[pace])]
      .map(({ version }) => version);
    expect(versions).toEqual([
      "pve-activity-0.1.0-experimental.15", "pve-dungeon-0.1.0-experimental.9",
      ...wavePaces.map((pace) => `pve-activity-0.1.0-experimental.16-${pace}`),
    ]);
    for (const pace of wavePaces) {
      expect({ ...pacedWaveExpeditionRules[pace], version: waveExpeditionRules[pace].version }).toEqual(waveExpeditionRules[pace]);
    }
  });

  test("as poções iniciais têm fluxo econômico próprio (D-348)", () => {
    expect(economyFlowOf("assets", "starter-potions")).toMatchObject({ id: "starter-potions", classes: { stacks: "emission" } });
  });
});
