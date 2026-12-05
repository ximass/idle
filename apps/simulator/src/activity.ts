import {
  advancePveActivity, advancePveParty, createRandomState, experienceForLevel, type PveActivityDefinition, startPveActivity,
  startPveParty,
} from "@medieval-rpg/game-engine";
import {
  type ClassId, type CombatPosition, classIds, type PveActivityCharacter, type PveActivityStack, type PveParty,
} from "@medieval-rpg/game-types";
import { type BuildOptions, simulatedBuild } from "./builds.js";
import { alphaNormalDungeon, alphaSoloExpedition } from "./targets.js";

const seedDerivation = "simulator-activity-seed-v1";
const hourMs = 3_600_000;
const positions = ["front", "middle", "rear"] as const satisfies readonly CombatPosition[];

/** Padrões históricos do simulador: Campos Verdes e Covil das Presas da Alpha (alvo `alpha` em `targets.ts`). */
export const soloExpedition: PveActivityDefinition = alphaSoloExpedition;
export const normalDungeon: PveActivityDefinition = alphaNormalDungeon;

export interface ActivityComparisonOptions {
  readonly baseSeed: string;
  readonly level: number;
  readonly hours: number;
  /** Padrão: perfil `reference`, como na calibração da M3.04. */
  readonly build?: BuildOptions;
  /** Expedição solo e dungeon comparadas; o padrão é a Alpha (`soloExpedition` e `normalDungeon`). */
  readonly solo?: PveActivityDefinition;
  readonly dungeon?: PveActivityDefinition;
}

const referenceBuild: BuildOptions = { profile: "reference", variant: 1 };

interface Yield {
  /** Horas até o prazo ou até a regra que encerrou a atividade. */
  readonly hours: number;
  readonly gold: bigint;
  /** Unidades de itens: pilhas obtidas mais equipamentos. */
  readonly items: bigint;
  readonly equipment: number;
  readonly experience: bigint;
}

/** Semente por atividade, independente da ordem de execução. */
export function deriveActivitySeed(baseSeed: string, activityId: string, key: string): string {
  const state = createRandomState(baseSeed, seedDerivation, activityId, key);
  return state.words.map((word) => word.toString(16).padStart(8, "0")).join("");
}

/**
 * Personagem simulado sem recursos gastos. O perfil `reference` repete a build solo da M3.02 em rank 1,
 * sem pontos livres nem equipamento.
 */
function referenceCharacter(
  classId: ClassId, level: number, definition: PveActivityDefinition, build: BuildOptions,
): PveActivityCharacter {
  const { weaponId, allocated, modifiers, skillLoadout } = simulatedBuild(classId, level, build, definition.content);
  return {
    id: classId, classId, level, weaponId, allocated, modifiers, skillLoadout, resources: null,
    experience: experienceForLevel(level, definition.rules.experienceCurve),
  };
}

function units(loot: readonly PveActivityStack[], equipment: number): bigint {
  return loot.reduce((sum, { quantity }) => sum + quantity, BigInt(equipment));
}

function soloYield(
  classId: ClassId, { baseSeed, level, hours, build = referenceBuild, solo = soloExpedition }: ActivityComparisonOptions,
): Yield {
  const untilMs = hours * hourMs;
  const seed = deriveActivitySeed(baseSeed, solo.location.id, classId);
  const start = startPveActivity({ character: referenceCharacter(classId, level, solo, build), seed, reserved: [] }, solo);
  const batch = advancePveActivity(start, solo, { untilMs, closing: true, reserved: [] });
  return {
    hours: (batch.endedAtMs ?? untilMs) / hourMs, gold: batch.gold, experience: batch.experience,
    items: units(batch.loot, batch.equipmentGrants.length), equipment: batch.equipmentGrants.length,
  };
}

function dungeonYield(
  composition: readonly [ClassId, ClassId, ClassId],
  { baseSeed, level, hours, build = referenceBuild, dungeon = normalDungeon }: ActivityComparisonOptions,
) {
  const untilMs = hours * hourMs;
  const party = composition.map((classId, index) => ({
    ...referenceCharacter(classId, level, dungeon, build), position: positions[index] ?? "rear",
  })) as unknown as PveParty;
  const seed = deriveActivitySeed(baseSeed, dungeon.location.id, composition.join("/"));
  const batch = advancePveParty(startPveParty({ party, seed, reserved: [] }, dungeon), dungeon,
    { untilMs, closing: true, reserved: [] });
  return {
    hours: (batch.endedAtMs ?? untilMs) / hourMs, gold: batch.gold, experience: 0n,
    items: units(batch.loot, batch.equipmentGrants.length), equipment: batch.equipmentGrants.length,
    clears: batch.clears ?? 0, failures: batch.totals.defeats + batch.totals.draws,
    endedEarly: batch.endReason !== undefined,
  };
}

const perHour = (value: bigint | number, hours: number) => (hours > 0 ? Number(value) / hours : 0);
const round = (value: number) => Math.round(value * 100) / 100;

/** Todas as composições sem repetir classe, em ordem estável das classes. */
export function trioCompositions(): (readonly [ClassId, ClassId, ClassId])[] {
  const result: (readonly [ClassId, ClassId, ClassId])[] = [];
  for (const [i, first] of classIds.entries()) {
    for (const [j, second] of classIds.entries()) {
      if (j <= i) continue;
      for (const [k, third] of classIds.entries()) if (k > j) result.push([first, second, third]);
    }
  }
  return result;
}

/**
 * Compara, por personagem-hora, a dungeon Normal com os mesmos três personagens em expedições solo
 * no mesmo nível. Meta experimental: o dobro de ouro e de itens (D-292).
 */
export function compareDungeonWithSolo(options: ActivityComparisonOptions) {
  const { solo: soloDefinition = soloExpedition, dungeon: dungeonDefinition = normalDungeon } = options;
  const solo = new Map(classIds.map((classId) => [classId, soloYield(classId, options)]));
  const compositions = trioCompositions().map((composition) => {
    const dungeon = dungeonYield(composition, options);
    const members = composition.map((classId) => {
      const value = solo.get(classId);
      if (value === undefined) throw new Error(`Referência solo ausente: ${classId}`);
      return value;
    });
    const soloGold = members.reduce((sum, member) => sum + perHour(member.gold, member.hours), 0);
    const soloItems = members.reduce((sum, member) => sum + perHour(member.items, member.hours), 0);
    const soloEquipment = members.reduce((sum, member) => sum + perHour(member.equipment, member.hours), 0);
    const equipmentPerHour = perHour(dungeon.equipment, dungeon.hours);
    const goldPerHour = perHour(dungeon.gold, dungeon.hours);
    const itemsPerHour = perHour(dungeon.items, dungeon.hours);
    return {
      composition: composition.join("/"),
      hours: round(dungeon.hours), endedEarly: dungeon.endedEarly, clears: dungeon.clears, failures: dungeon.failures,
      clearsPerHour: round(perHour(dungeon.clears, dungeon.hours)),
      goldPerHour: round(goldPerHour), itemsPerHour: round(itemsPerHour),
      equipmentPerHour: round(equipmentPerHour),
      soloGoldPerHour: round(soloGold), soloItemsPerHour: round(soloItems), soloEquipmentPerHour: round(soloEquipment),
      goldRatio: round(soloGold > 0 ? goldPerHour / soloGold : 0),
      itemRatio: round(soloItems > 0 ? itemsPerHour / soloItems : 0),
      equipmentRatio: round(soloEquipment > 0 ? equipmentPerHour / soloEquipment : 0),
    };
  });
  const mean = (pick: (entry: (typeof compositions)[number]) => number) =>
    round(compositions.reduce((sum, entry) => sum + pick(entry), 0) / compositions.length);
  return {
    configuration: {
      kind: "dungeon-vs-solo", seedDerivation, baseSeed: options.baseSeed, level: options.level, hours: options.hours,
      builds: options.build === undefined || options.build.profile === "reference"
        ? "soloReferenceBuilds rank 1, sem pontos livres, equipamento ou poções"
        : `perfil ${options.build.profile}, variante ${options.build.variant}, sem poções`,
      dungeon: {
        location: dungeonDefinition.location.id, activityVersion: dungeonDefinition.rules.version, versions: dungeonDefinition.combatRules.versions,
      },
      solo: {
        location: soloDefinition.location.id, activityVersion: soloDefinition.rules.version, versions: soloDefinition.combatRules.versions,
      },
    },
    solo: classIds.map((classId) => {
      const value = solo.get(classId);
      if (value === undefined) throw new Error(`Referência solo ausente: ${classId}`);
      return {
        classId, hours: round(value.hours), goldPerHour: round(perHour(value.gold, value.hours)),
        itemsPerHour: round(perHour(value.items, value.hours)), equipmentPerHour: round(perHour(value.equipment, value.hours)),
        experiencePerHour: round(perHour(value.experience, value.hours)),
      };
    }),
    summary: {
      goldRatio: mean(({ goldRatio }) => goldRatio), itemRatio: mean(({ itemRatio }) => itemRatio),
      equipmentRatio: mean(({ equipmentRatio }) => equipmentRatio),
      clearsPerHour: mean(({ clearsPerHour }) => clearsPerHour),
      endedEarly: compositions.filter(({ endedEarly }) => endedEarly).length,
    },
    compositions,
  };
}
