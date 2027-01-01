import type { CombatContent, GameRules, PveActivityRules, PvpMatchDefinition, WorldCatalog } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { calibratedDungeonRules, calibratedWaveExpeditionRules } from "./paced-expeditions.js";
import type { WavePace } from "./waves.js";
import {
  pacedArenaTraining, pacedContent, pacedExpeditionRules, pacedRankedArena, pacedRules, pacedWaveCombatRules, pacedWorldCatalog,
} from "./weapon-pacing.js";

// D-351. Os ranks preservam os custos, tempos e efeitos originais, inclusive a parcela percentual de mana.
const contentVersion = "0.1.0-experimental.16";
export const unifiedContent = freezeFixture<CombatContent>({
  ...pacedContent, contentVersion, actionSlots: "shared",
  skills: pacedContent.skills.map((skill) => skill.kind === "ultimate"
    ? { ...skill, kind: "active", requiredLevel: 1 } : skill),
});

function withSkills(rules: GameRules): GameRules {
  return freezeFixture({ ...rules, versions: { ...rules.versions, contentVersion } });
}

export const unifiedRules = withSkills(pacedRules);
export const unifiedWaveCombatRules = withSkills(pacedWaveCombatRules);
export const unifiedWorldCatalog = freezeFixture<WorldCatalog>({
  ...pacedWorldCatalog, version: "world-0.1.0-experimental.3", contentVersion,
});

export const unifiedExpeditionRules = freezeFixture<PveActivityRules>({
  ...pacedExpeditionRules, version: "pve-activity-0.1.0-experimental.18",
});
export function unifiedWaveRules(pace: WavePace): PveActivityRules {
  return freezeFixture({
    ...calibratedWaveExpeditionRules[pace], version: `pve-activity-0.1.0-experimental.19-${pace}`,
  });
}
export const unifiedDungeonRules = freezeFixture<PveActivityRules>({
  ...calibratedDungeonRules, version: "pve-dungeon-0.1.0-experimental.11",
});

export const unifiedArenaTraining = freezeFixture<PvpMatchDefinition>({
  rules: { ...pacedArenaTraining.rules, version: "pvp-training-0.1.0-experimental.5" },
  combatRules: unifiedRules, content: unifiedContent,
});
export const unifiedRankedArena = freezeFixture<PvpMatchDefinition>({
  rules: { ...pacedRankedArena.rules, version: "pvp-ranked-0.1.0-experimental.3" },
  combatRules: withSkills(pacedRankedArena.combatRules), content: unifiedContent,
});
