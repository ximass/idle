import {
  areaSkillContent, areaSkillRules, currentContent, type PacedLocationId, unifiedArenaTraining, unifiedRankedArena, type WavePace,
} from "@medieval-rpg/game-content";
import type { PveActivityDefinition } from "@medieval-rpg/game-engine";
import { classIds, type PvpMatchDefinition } from "@medieval-rpg/game-types";
import { trioCompositions } from "./activity.js";
import { type BuildVariant, buildVariants } from "./builds.js";
import { dungeonRun } from "./paced.js";
import { simulatePvpMatrix } from "./six-classes.js";
import { unifiedBossExpedition, unifiedRoomDungeon, pacedWaveExpedition } from "./targets.js";
import { measureWaveCell } from "./waves.js";

// Preserva a comparação de D-351 (.16) com a reformulação experimental de `docs/habilidades-em-area.md`. Só o conteúdo de
// combate e a versão do motor mudam: localidades, ritmos, recompensas, equipamentos e sementes são os mesmos.

const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;

export const skillSets = ["current", "area"] as const;
export type SkillSet = (typeof skillSets)[number];

export function withSkillSet(definition: PveActivityDefinition, set: SkillSet): PveActivityDefinition {
  return set === "current" ? definition : { ...definition, combatRules: areaSkillRules, content: areaSkillContent };
}

export function arenaWithSkillSet(definition: PvpMatchDefinition, set: SkillSet): PvpMatchDefinition {
  if (set === "current") return definition;
  return {
    ...definition, content: areaSkillContent, combatRules: { ...definition.combatRules, versions: areaSkillRules.versions },
  };
}

const wave = (location: PacedLocationId, pace: WavePace, level: number) =>
  ({ id: `${location}:${pace}`, level, definition: pacedWaveExpedition(location, pace, true) });

const soloScopes = [
  wave("green-fields", "normal", 5), wave("green-fields", "normal", 10), wave("green-fields", "aggressive", 10),
  wave("eldoria-outskirts", "normal", 12), wave("whispering-thicket", "normal", 16),
  wave("mist-hollow", "normal", 22), wave("mist-hollow", "aggressive", 22),
  { id: "hollow-oak-clearing", level: 20, definition: unifiedBossExpedition },
];
const dungeonLevels = [8, 15] as const;
const arenaLevels = [10, 20] as const;

/** Partes independentes do relatório: podem rodar em processos paralelos sem mudar os resultados. */
export const areaSkillParts = ["solo", "dungeon", "arena"] as const;
export type AreaSkillPart = (typeof areaSkillParts)[number];

export interface AreaSkillOptions {
  readonly baseSeed: string;
  /** Horas por célula de expedição e por composição no Covil. */
  readonly hours: number;
  /** Partidas por par ordenado na arena. */
  readonly runs: number;
  /** Ausente, todas. */
  readonly parts?: readonly AreaSkillPart[];
}

export function simulateAreaSkills({ baseSeed, hours, runs, parts = areaSkillParts }: AreaSkillOptions) {
  const solo = !parts.includes("solo") ? [] : soloScopes.flatMap(({ id, level, definition }) => buildVariants.flatMap((variant) => skillSets.map((set) => {
    const cells = classIds.map((classId) => measureWaveCell({
      definition: withSkillSet(definition, set), classId, level, hours, baseSeed, potions: { reserve: 10n }, field: false, variant,
    }));
    const golds = cells.map(({ goldPerHour }) => goldPerHour);
    return {
      scope: id, level, variant, set, meanGoldPerHour: round(mean(golds), 0), classRatio: round(Math.max(...golds) / Math.min(...golds)),
      deathsPerHour: round(mean(cells.map((cell) => cell.deaths / cell.hours))),
      ...Object.fromEntries(cells.map(({ classId, goldPerHour }) => [classId, round(goldPerHour, 0)])),
      ...Object.fromEntries(cells.map((cell) => [`${cell.classId}Deaths`, round(cell.deaths / cell.hours, 1)])),
    };
  })));
  const dungeon = !parts.includes("dungeon") ? [] : dungeonLevels.flatMap((level) => buildVariants.flatMap((variant) => skillSets.map((set) => {
    const rows = trioCompositions().map((composition) => {
      const run = dungeonRun(withSkillSet(unifiedRoomDungeon, set), composition, level, hours, baseSeed, variant);
      const fought = run.rooms.reduce((sum, room) => sum + room.fought, 0);
      return {
        composition, goldPerHour: run.gold / run.hours, clearsPerHour: run.clears / run.hours,
        won: run.rooms.reduce((sum, room) => sum + room.won, 0) / fought,
        seconds: run.rooms.reduce((sum, room) => sum + room.ms, 0) / fought / 1_000, potions: run.potionsUsed / run.hours,
      };
    });
    const golds = rows.map(({ goldPerHour }) => goldPerHour);
    return {
      level, variant, set, goldPerHour: round(mean(golds), 0), compositionRatio: round(Math.max(...golds) / Math.min(...golds)),
      roomsWonRate: round(mean(rows.map(({ won }) => won)), 4), roomSeconds: round(mean(rows.map(({ seconds }) => seconds)), 1),
      potionsPerHour: round(mean(rows.map(({ potions }) => potions)), 1),
      goldByClass: Object.fromEntries(classIds.map((classId) =>
        [classId, round(mean(rows.filter(({ composition }) => composition.includes(classId)).map(({ goldPerHour }) => goldPerHour)), 0)])),
    };
  })));
  const arenas: readonly { readonly id: string; readonly definition: PvpMatchDefinition }[] = [
    { id: "training", definition: unifiedArenaTraining }, { id: "ranked", definition: unifiedRankedArena },
  ];
  const arena = !parts.includes("arena") ? [] : arenas.flatMap(({ id, definition }) => arenaLevels.flatMap((level) => buildVariants.flatMap((variant: BuildVariant) =>
    skillSets.map((set) => {
      const { summary, classes } = simulatePvpMatrix(
        { baseSeed, level, runs, profile: "equipped", variant, inventory: currentContent.inventory }, arenaWithSkillSet(definition, set),
      );
      return {
        arena: id, level, variant, set, p50Ms: summary.duration.p50Ms, drawRate: summary.drawRate, flagged: summary.flagged.length,
        score: Object.fromEntries(classes.map(({ classId, meanExpectedScore }) => [classId, meanExpectedScore])),
      };
    }))));
  return {
    configuration: {
      kind: "area-skills", baseSeed, hours, runs, parts, profile: "equipped", potions: 10, inventory: currentContent.inventory.version,
      versions: { current: unifiedBossExpedition.combatRules.versions, area: areaSkillRules.versions },
    },
    solo, dungeon, arena,
  };
}
