import type {
  CombatContent, GameRules, PveActivityRules, PvpMatchDefinition, PvpMatchRules, WorldCatalog,
} from "@medieval-rpg/game-types";
import { autoPotionDungeonRules, classGearArenaTrainingRules } from "./class-gear.js";
import { freezeFixture } from "./experimental.js";
import { mvpRankedArena } from "./mvp-ranked-arena.js";
import { waveCombatRules, type WavePace, wavePaceParameters, wavePaces } from "./waves.js";
import { worldCatalog } from "./world-catalog.js";
import { worldContent, worldRules } from "./world-monsters.js";
import { autoPotionExpeditionRules } from "./world-regions.js";

// Intervalos de armas de D-347 (M4.07.e), arredondados a 50 ms. Só os intervalos mudam; o conteúdo é o do mundo
// (`0.1.0-experimental.13`), que contém o de Campos Verdes e do Covil, para que uma versão sirva a todas as
// atividades e às arenas. A API ainda não usa estas definições: a troca acompanha a calibração da etapa 3.
const contentVersion = "0.1.0-experimental.14";

/** Intervalo do ataque básico, em ms, das armas alteradas por D-347. */
export const pacedWeaponIntervalsMs: Readonly<Record<string, number>> = freezeFixture({
  "acolyte-mace": 1_500,
  "iron-mace": 1_300,
  "pilgrim-staff": 1_250,
  "oathkeeper-mace": 1_150,
  "hunter-bow": 2_500,
  "oakheart-longbow": 2_450,
  "steel-dagger": 2_250,
  "fang-stiletto": 2_100,
});

export const pacedContent = freezeFixture<CombatContent>({
  ...worldContent,
  contentVersion,
  weapons: worldContent.weapons.map((weapon) => {
    const interval = pacedWeaponIntervalsMs[weapon.id];
    return interval === undefined ? weapon : { ...weapon, baseAttackIntervalMs: interval };
  }),
});

/** Expedições de um encontro, dungeon e arena de treinamento. */
export const pacedRules = freezeFixture<GameRules>({
  ...worldRules,
  versions: { ...worldRules.versions, contentVersion },
});

/** Expedições em ondas: o mesmo motor de `waveCombatRules`, com o conteúdo novo. */
export const pacedWaveCombatRules = freezeFixture<GameRules>({
  ...waveCombatRules,
  versions: { ...waveCombatRules.versions, contentVersion },
});

/** Expedição de um encontro por vez: hoje, só a localidade do chefe solo a manterá (D-350). */
export const pacedExpeditionRules = freezeFixture<PveActivityRules>({
  ...autoPotionExpeditionRules,
  version: "pve-activity-0.1.0-experimental.15",
});

/** Uma versão de atividade por ritmo, com os parâmetros de ondas medidos na etapa 1a. */
export const pacedWaveExpeditionRules: Readonly<Record<WavePace, PveActivityRules>> = freezeFixture(
  Object.fromEntries(wavePaces.map((pace) => [pace, {
    ...autoPotionExpeditionRules,
    version: `pve-activity-0.1.0-experimental.16-${pace}`,
    // Mesmo limite de segurança do trecho das regras `experimental.14`.
    encounterMaxMs: 600_000,
    waves: wavePaceParameters[pace],
  }])) as Record<WavePace, PveActivityRules>,
);

/** Dungeon no formato atual (etapas de um combate), com o conteúdo novo. */
export const pacedDungeonRules = freezeFixture<PveActivityRules>({
  ...autoPotionDungeonRules,
  version: "pve-dungeon-0.1.0-experimental.9",
});

export const pacedWorldCatalog = freezeFixture<WorldCatalog>({
  ...worldCatalog,
  version: "world-0.1.0-experimental.2",
  contentVersion,
});

export const pacedArenaTrainingRules = freezeFixture<PvpMatchRules>({
  ...classGearArenaTrainingRules,
  version: "pvp-training-0.1.0-experimental.4",
});

export const pacedArenaTraining: PvpMatchDefinition = freezeFixture({
  rules: pacedArenaTrainingRules,
  combatRules: pacedRules,
  content: pacedContent,
});

/** A ranqueada da M4.04 (motor e escala de dano) sobre o conteúdo novo. A calibração segue com a M4.07.f. */
export const pacedRankedArena = freezeFixture<PvpMatchDefinition>({
  rules: { ...mvpRankedArena.rules, version: "pvp-ranked-0.1.0-experimental.2" },
  combatRules: {
    ...mvpRankedArena.combatRules,
    versions: { ...mvpRankedArena.combatRules.versions, contentVersion },
  },
  content: pacedContent,
});
