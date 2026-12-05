import {
  type CombatContent,
  type DungeonDefinition,
  type LocationDefinition,
  type MonsterCategory,
  monsterCategories,
  type WorldCatalog,
} from "@medieval-rpg/game-types";
import { requireValue } from "./numeric.js";

type WorldLocation = LocationDefinition | DungeonDefinition;

const identifierPattern = /^[a-z0-9][a-z0-9.:-]{0,127}$/;

function identifier(value: unknown, field: string): string {
  requireValue(typeof value === "string" && identifierPattern.test(value), field, "identificador inválido");
  return value;
}

/** Monstros usados por uma localidade, com o papel de cada um (encontro de expedição, etapa, aliado ou chefe da dungeon). */
function usedMonsters(location: WorldLocation): readonly string[] {
  if (location.mode === "dungeon") {
    const stages = [...location.stages, location.boss];
    return stages.flatMap(({ monsterId, allies }) => [monsterId, ...allies]);
  }
  return location.encounters.flatMap(({ monsterId, allies }) => [monsterId, ...(allies ?? [])]);
}

/**
 * Valida o catálogo de mundo contra o conteúdo de combate e as localidades publicadas: IDs, monstros existentes, uma
 * entrada de taxonomia por monstro usado, regiões disjuntas, localidades existentes e coerência da categoria de chefe.
 * Não consulta nada fora dos argumentos e não os altera.
 */
export function validateWorldCatalog(
  world: WorldCatalog,
  combatContent: CombatContent,
  locations: readonly WorldLocation[],
): void {
  identifier(world.version, "world.version");
  requireValue(world.contentVersion === combatContent.contentVersion, "world.contentVersion", "versão incompatível");
  requireValue(Array.isArray(world.taxonomy), "world.taxonomy", "esperada lista");
  requireValue(Array.isArray(world.regions), "world.regions", "esperada lista");

  const monsterIds = new Set(combatContent.monsters.map(({ id }) => id));
  const categories = new Map<string, MonsterCategory>();
  for (const [index, entry] of world.taxonomy.entries()) {
    const field = `world.taxonomy[${index}]`;
    const monsterId = identifier(entry.monsterId, `${field}.monsterId`);
    requireValue(monsterIds.has(monsterId), `${field}.monsterId`, "monstro ausente");
    requireValue(!categories.has(monsterId), `${field}.monsterId`, "monstro repetido");
    requireValue(monsterCategories.includes(entry.category), `${field}.category`, "categoria desconhecida");
    identifier(entry.family, `${field}.family`);
    categories.set(monsterId, entry.category);
  }

  const locationsById = new Map<string, WorldLocation>();
  for (const [index, location] of locations.entries()) {
    const field = `locations[${index}]`;
    const id = identifier(location.id, `${field}.id`);
    requireValue(!locationsById.has(id), `${field}.id`, "localidade repetida");
    locationsById.set(id, location);
    for (const monsterId of usedMonsters(location)) {
      requireValue(categories.has(monsterId), `${field}.monsters`, `monstro sem entrada de taxonomia: ${monsterId}`);
    }
    validateBossCoherence(location, categories, field);
  }

  const regionIds = new Set<string>();
  const locationRegion = new Map<string, string>();
  for (const [index, region] of world.regions.entries()) {
    const field = `world.regions[${index}]`;
    const regionId = identifier(region.id, `${field}.id`);
    requireValue(!regionIds.has(regionId), `${field}.id`, "região repetida");
    regionIds.add(regionId);
    requireValue(Array.isArray(region.locationIds) && region.locationIds.length > 0, `${field}.locationIds`, "lista vazia");
    for (const [locationIndex, locationId] of region.locationIds.entries()) {
      const locationField = `${field}.locationIds[${locationIndex}]`;
      identifier(locationId, locationField);
      requireValue(locationsById.has(locationId), locationField, "localidade ausente");
      requireValue(!locationRegion.has(locationId), locationField, "localidade em mais de uma região");
      locationRegion.set(locationId, regionId);
    }
  }
}

/**
 * O chefe só aparece como único encontro de uma localidade solo ou como chefe final de uma dungeon, e o chefe da
 * dungeon tem a categoria `boss`.
 */
function validateBossCoherence(location: WorldLocation, categories: ReadonlyMap<string, MonsterCategory>, field: string): void {
  if (location.mode === "dungeon") {
    requireValue(categories.get(location.boss.monsterId) === "boss", `${field}.boss.monsterId`, "o chefe da dungeon precisa ter a categoria boss");
    for (const [index, stage] of location.stages.entries()) {
      requireValue(
        [stage.monsterId, ...stage.allies].every((monsterId) => categories.get(monsterId) !== "boss"),
        `${field}.stages[${index}]`,
        "monstro de categoria boss fora do chefe final",
      );
    }
    requireValue(location.boss.allies.every((monsterId) => categories.get(monsterId) !== "boss"), `${field}.boss.allies`, "aliado de categoria boss");
    return;
  }
  for (const [index, encounter] of location.encounters.entries()) {
    const monsters = [encounter.monsterId, ...(encounter.allies ?? [])];
    if (!monsters.some((monsterId) => categories.get(monsterId) === "boss")) continue;
    requireValue(location.encounters.length === 1, `${field}.encounters[${index}]`, "o chefe precisa ser o único encontro da localidade");
    requireValue(
      location.mode === "solo" && categories.get(encounter.monsterId) === "boss" && encounter.allies === undefined,
      `${field}.encounters[${index}]`,
      "o chefe de expedição enfrenta o personagem sozinho",
    );
  }
}
