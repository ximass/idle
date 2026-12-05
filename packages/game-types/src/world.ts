import type { MonsterId } from "./combat-content.js";

/** Categoria de monstro (D-117): comum, elite e chefe, sem minichefe. */
export const monsterCategories = Object.freeze(["common", "elite", "boss"] as const);
export type MonsterCategory = (typeof monsterCategories)[number];

/** Categoria e família de um monstro; dado de mundo, fora de `MonsterDefinition` (D-333). */
export interface MonsterTaxonomyEntry {
  readonly monsterId: MonsterId;
  readonly category: MonsterCategory;
  /** Família em kebab-case (D-118), por exemplo `beast` ou `undead`. */
  readonly family: string;
}

/** Agrupamento de localidades, solo ou dungeon; uma localidade pertence a no máximo uma região. */
export interface RegionDefinition {
  readonly id: string;
  readonly locationIds: readonly string[];
}

/** Catálogo de mundo versionado: taxonomia dos monstros e regiões. */
export interface WorldCatalog {
  readonly version: string;
  /** Versão do conteúdo de combate cujos monstros a taxonomia descreve. */
  readonly contentVersion: string;
  readonly taxonomy: readonly MonsterTaxonomyEntry[];
  readonly regions: readonly RegionDefinition[];
}
