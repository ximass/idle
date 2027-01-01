import {
  autoPotionDungeonRules, autoPotionExpeditionRules, classGearContent, classGearRules, currentContent, eldoriaLocations, fangDenClassGear,
  greenFieldsGear, type PacedLocationId, pacedLocationIds, paceMinimumLevels, wavePaces, worldContent, worldRules,
} from "@medieval-rpg/game-content";
import { advancePveParty, type PveActivityDefinition, startPveParty } from "@medieval-rpg/game-engine";
import { type ClassId, type CombatPosition, classIds, type PveParty } from "@medieval-rpg/game-types";
import { deriveActivitySeed, potionStart, stackQuantity, trioCompositions } from "./activity.js";
import type { BuildVariant } from "./builds.js";
import { pacedBossExpedition, pacedRoomDungeon, pacedWaveExpedition, unifiedBossExpedition, unifiedRoomDungeon } from "./targets.js";
import { equippedCharacter, frozenLevel, measureRecruits, measureWaveCell } from "./waves.js";

// Etapa 3e: relatórios das localidades em ondas e do Covil em salas contra o que a API executava antes.
// Método de D-344 e D-345: perfil `equipped`, reinício a cada fim, 10 poções por personagem.

const hourMs = 3_600_000;
const positions = ["front", "middle", "rear"] as const satisfies readonly CombatPosition[];
const round = (value: number, digits = 2) => Math.round(value * 10 ** digits) / 10 ** digits;
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
const ratioOf = (value: number, base: number | undefined) => base === undefined || base === 0 ? null : round(value / base);

export const pacedReportLocationIds: readonly string[] = [...pacedLocationIds, "hollow-oak-clearing", "fang-den"];

/** Expedição de um encontro por vez, com os intervalos anteriores: a referência de D-350. */
function referenceExpedition(locationId: string): PveActivityDefinition {
  if (locationId === "green-fields") {
    return { rules: autoPotionExpeditionRules, location: greenFieldsGear, combatRules: classGearRules, content: classGearContent };
  }
  const location = eldoriaLocations.find(({ id }) => id === locationId);
  if (location === undefined) throw new RangeError(`Localidade desconhecida: ${locationId}. Disponíveis: ${pacedReportLocationIds.join(", ")}`);
  return { rules: autoPotionExpeditionRules, location, combatRules: worldRules, content: worldContent };
}

function variantsOf(locationId: string, beforeBalance: boolean): readonly { readonly id: string; readonly definition: PveActivityDefinition }[] {
  const reference = { id: "reference", definition: referenceExpedition(locationId) };
  const paced = pacedLocationIds.find((id) => id === locationId);
  return paced === undefined
    ? [reference, { id: "single", definition: beforeBalance ? unifiedBossExpedition : pacedBossExpedition }]
    : [reference, ...wavePaces.map((pace) => ({ id: pace, definition: pacedWaveExpedition(paced, pace, beforeBalance) }))];
}

export interface PacedReportOptions {
  readonly baseSeed: string;
  readonly hours: number;
  readonly levels: readonly number[];
  readonly recruitRuns: number;
  readonly beforeBalance?: boolean;
  readonly classes?: readonly ClassId[];
}

export function simulatePacedLocation(locationId: string, { baseSeed, hours, levels, recruitRuns, beforeBalance = false, classes = classIds }: PacedReportOptions) {
  const variants = variantsOf(locationId, beforeBalance);
  const rows = variants.flatMap(({ id, definition }) => levels.filter((level) => level >= definition.location.minimumLevel)
    .flatMap((level) => classes.map((classId) => ({
      variant: id, ...measureWaveCell({ definition, classId, level, hours, baseSeed, potions: { reserve: 10n }, field: false }),
    }))));
  const cellsOf = (variant: string, level: number) => rows.filter((row) => row.variant === variant && row.level === level);
  const summary = variants.flatMap(({ id }) => levels.flatMap((level) => {
    const cells = cellsOf(id, level);
    if (cells.length === 0) return [];
    const average = (variant: string, pick: (row: (typeof rows)[number]) => number) => {
      const found = cellsOf(variant, level);
      return found.length === 0 ? undefined : mean(found.map(pick));
    };
    const gold = mean(cells.map((row) => row.goldPerHour));
    const experience = mean(cells.map((row) => row.experiencePerHour));
    const items = mean(cells.map((row) => row.itemsPerHour));
    const golds = cells.map((row) => row.goldPerHour);
    const medians = cells.flatMap((row) => row.medianKillsPerExpedition ?? []);
    return [{
      variant: id, level, goldPerHour: round(gold), experiencePerHour: round(experience), itemsPerHour: round(items, 1),
      goldVsReference: ratioOf(gold, average("reference", (row) => row.goldPerHour)),
      experienceVsReference: ratioOf(experience, average("reference", (row) => row.experiencePerHour)),
      itemsVsReference: ratioOf(items, average("reference", (row) => row.itemsPerHour)),
      goldVsNormal: ratioOf(gold, average("normal", (row) => row.goldPerHour)),
      experienceVsNormal: ratioOf(experience, average("normal", (row) => row.experiencePerHour)),
      classRatio: round(Math.max(...golds) / Math.min(...golds)),
      lowestMedianKills: medians.length === 0 ? null : Math.min(...medians),
      deathsPerHour: round(mean(cells.map((row) => row.deaths / row.hours))),
      minutesPerExpedition: round(mean(cells.map((row) => row.minutesPerExpedition ?? row.hours * 60))),
      potionsUsedPerHour: round(mean(cells.map((row) => row.potionsUsedPerHour)), 1),
      potionsDroppedPerHour: round(mean(cells.map((row) => row.potionsDroppedPerHour)), 1),
    }];
  }));
  // Recruta só existe no primeiro local, e só nos ritmos abertos no nível 1; D-345 pede 5 poções.
  const recruits = locationId !== "green-fields" ? [] : variants.filter(({ definition }) => definition.location.minimumLevel === 1)
    .flatMap(({ id, definition }) => classes.map((classId) => ({
      variant: id, ...measureRecruits(definition, classId, recruitRuns, baseSeed, { reserve: 5n }),
    })));
  const paced = pacedLocationIds.find((id) => id === locationId);
  return {
    configuration: {
      kind: "waves-location", location: locationId, baseSeed, hours, levels, classes, recruitRuns,
      potions: { equipped: 10, recruit: 5 },
      ...(paced === undefined ? {} : { paceMinimumLevels: paceMinimumLevels[paced] }),
      variants: variants.map(({ id, definition: { rules, location, combatRules } }) => ({
        id, activityVersion: rules.version, versions: combatRules.versions, waves: rules.waves ?? null,
        rewards: "encounters" in location ? location.encounters.map(({ monsterId, experience, gold }) => ({ monsterId, experience, gold })) : [],
      })),
    },
    summary, rows, recruits,
  };
}

/** Localidade de caça de maior nível liberada: o lado solo de D-292 e D-344. */
export function huntingLocationFor(level: number): PacedLocationId {
  const found = pacedLocationIds.findLast((id) => paceMinimumLevels[id].normal <= level);
  if (found === undefined) throw new RangeError(`Nenhuma localidade de caça para o nível ${level}`);
  return found;
}

const currentDungeonVariants: readonly { readonly id: string; readonly definition: PveActivityDefinition }[] = [
  {
    id: "reference",
    definition: { rules: autoPotionDungeonRules, location: fangDenClassGear, combatRules: classGearRules, content: classGearContent },
  },
  { id: "rooms", definition: pacedRoomDungeon },
];

/** Uma atividade de dungeon do trio, com 30 poções, e o desfecho de cada sala. */
export function dungeonRun(
  definition: PveActivityDefinition, composition: readonly [ClassId, ClassId, ClassId], level: number, hours: number, baseSeed: string,
  variant: BuildVariant = 1,
) {
  const frozen = frozenLevel(definition);
  const party = composition.map((classId, index) => ({
    ...equippedCharacter(classId, level, frozen, variant), position: positions[index] ?? "rear",
  })) as unknown as PveParty;
  const untilMs = hours * hourMs;
  const reservation = potionStart(frozen, { reserve: 10n }, composition.length);
  const seed = deriveActivitySeed(baseSeed, `${frozen.location.id}:dungeon`, `${composition.join("/")}:${level}`);
  const batch = advancePveParty(startPveParty({ party, seed, ...reservation }, frozen), frozen,
    { untilMs, closing: true, reserved: reservation.reserved, collectEncounters: true });
  if (frozen.location.mode !== "dungeon") throw new RangeError("Dungeon esperada.");
  const stages = frozen.location.stages.length + 1;
  const rooms = Array.from({ length: stages }, () => ({ fought: 0, won: 0, draws: 0, ms: 0, maxMs: 0 }));
  let stage = 0;
  const encounters = (batch as typeof batch & { encounters?: readonly { durationMs: number; outcome: string }[] }).encounters ?? [];
  for (const { durationMs, outcome } of encounters) {
    const room = rooms[stage];
    if (room === undefined) throw new Error("Etapa fora da run.");
    room.fought += 1;
    room.ms += durationMs;
    room.maxMs = Math.max(room.maxMs, durationMs);
    if (outcome === "victory") room.won += 1;
    if (outcome === "draw") room.draws += 1;
    stage = outcome === "victory" ? (stage + 1) % stages : 0;
  }
  const potionId = frozen.rules.potion.itemId;
  return {
    hours: (batch.endedAtMs ?? untilMs) / hourMs, gold: Number(batch.gold),
    items: Number(batch.loot.reduce((sum, { quantity }) => sum + quantity, BigInt(batch.equipmentGrants.length))),
    equipment: batch.equipmentGrants.length, clears: batch.clears ?? 0,
    potionsUsed: Number(stackQuantity(batch.consumed, potionId)), potionsDropped: Number(stackQuantity(batch.loot, potionId)),
    endedEarly: batch.endReason !== undefined, rooms,
  };
}

/** D-292 e D-344: trio na dungeon contra os mesmos personagens caçando em ondas no ritmo `normal`. */
export function simulatePacedDungeon({
  baseSeed, hours, levels, beforeBalance = false,
}: Pick<PacedReportOptions, "baseSeed" | "hours" | "levels" | "beforeBalance">) {
  const dungeonVariants = currentDungeonVariants.map((entry) =>
    beforeBalance && entry.id === "rooms" ? { ...entry, definition: unifiedRoomDungeon } : entry);
  const results = levels.map((level) => {
    const hunting = huntingLocationFor(level);
    const solo = new Map(classIds.map((classId) => [classId, measureWaveCell({
      definition: pacedWaveExpedition(hunting, "normal", beforeBalance), classId, level, hours, baseSeed, potions: { reserve: 10n }, field: false,
    })]));
    const variants = dungeonVariants.map(({ id, definition }) => {
      const runs = trioCompositions().map((composition) => {
        const run = dungeonRun(definition, composition, level, hours, baseSeed);
        const members = composition.map((classId) => {
          const value = solo.get(classId);
          if (value === undefined) throw new Error(`Referência solo ausente: ${classId}`);
          return value;
        });
        const total = (pick: (cell: (typeof members)[number]) => number) => members.reduce((sum, cell) => sum + pick(cell), 0);
        return {
          composition: composition.join("/"), ...run,
          goldRatio: run.gold / run.hours / total((cell) => cell.goldPerHour),
          itemRatio: run.items / run.hours / total((cell) => cell.itemsPerHour),
          equipmentRatio: run.equipment / run.hours / total((cell) => cell.equipmentPerHour),
          soloPotionsUsedPerHour: total((cell) => cell.potionsUsedPerHour),
        };
      });
      const average = (pick: (run: (typeof runs)[number]) => number, digits = 2) => round(mean(runs.map(pick)), digits);
      const range = (pick: (run: (typeof runs)[number]) => number) =>
        [round(Math.min(...runs.map(pick))), round(Math.max(...runs.map(pick)))];
      const roomCount = runs[0]?.rooms.length ?? 0;
      const rooms = Array.from({ length: roomCount }, (_, index) => {
        const all = runs.flatMap((run) => run.rooms[index] ?? []);
        const sum = (pick: (room: (typeof all)[number]) => number) => all.reduce((value, room) => value + pick(room), 0);
        return {
          stage: index + 1, fought: sum((room) => room.fought), wonRate: round(sum((room) => room.won) / sum((room) => room.fought), 4),
          draws: sum((room) => room.draws), meanSeconds: round(sum((room) => room.ms) / sum((room) => room.fought) / 1_000, 1),
          maxSeconds: round(Math.max(...all.map((room) => room.maxMs)) / 1_000, 1),
        };
      });
      const fought = rooms.reduce((sum, room) => sum + room.fought, 0);
      return {
        variant: id,
        goldRatio: average((run) => run.goldRatio), goldRatioRange: range((run) => run.goldRatio),
        itemRatio: average((run) => run.itemRatio), itemRatioRange: range((run) => run.itemRatio),
        equipmentRatio: average((run) => run.equipmentRatio),
        goldPerHour: average((run) => run.gold / run.hours, 0), itemsPerHour: average((run) => run.items / run.hours, 1),
        clearsPerHour: average((run) => run.clears / run.hours, 1),
        roomsWonRate: round(rooms.reduce((sum, room) => sum + room.wonRate * room.fought, 0) / fought, 4),
        potionsUsedPerHour: average((run) => run.potionsUsed / run.hours, 1),
        potionsDroppedPerHour: average((run) => run.potionsDropped / run.hours, 1),
        soloPotionsUsedPerHour: average((run) => run.soloPotionsUsedPerHour, 1),
        endedEarly: runs.filter((run) => run.endedEarly).length, rooms,
      };
    });
    return { level, soloLocation: hunting, variants };
  });
  return {
    configuration: {
      kind: "waves-dungeon", location: "fang-den", baseSeed, hours, levels, compositions: trioCompositions().length,
      potions: "10 por personagem", inventory: currentContent.inventory.version,
      variants: dungeonVariants.map(({ id, definition: { rules, combatRules } }) => ({ id, activityVersion: rules.version, versions: combatRules.versions })),
    },
    results,
  };
}
