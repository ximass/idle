import { currentContent, currentInventoryContent, worldCatalog, worldContent, worldExpeditionRules } from "@medieval-rpg/game-content";
import { validateWorldCatalog } from "@medieval-rpg/game-engine";
import type {
  ActivityDrop, CombatContent, DungeonDefinition, LocationDefinition, MonsterCategory, WorldCatalog,
} from "@medieval-rpg/game-types";

type WorldLocation = LocationDefinition | DungeonDefinition;

/**
 * Localidades vigentes: as que os últimos executores de produção iniciam. Campos Verdes e o Covil seguem nos executores
 * `classGear` (o conteúdo delas não mudou na M4.06); as quatro localidades do Bosque de Eldoria vêm do conteúdo do mundo.
 * A lista é a de `currentContent`, a mesma que o teste de escopo do MVP confere.
 */
export const currentLocations: readonly WorldLocation[] = currentContent.locations;

function dropsOf(location: WorldLocation): readonly ActivityDrop[] {
  return location.mode === "dungeon"
    ? [...location.stages, location.boss].flatMap(({ drops }) => drops)
    : location.encounters.flatMap(({ drops }) => drops);
}

/** Recusa drop de item ou equipamento fora do catálogo de inventário das novas concessões. */
export function validateLocationDrops(
  locations: readonly WorldLocation[], inventory: typeof currentInventoryContent, potionItemId: string,
): void {
  const stacks = new Set(inventory.stackIds);
  const equipment = new Set(inventory.equipment.map(({ id }) => id));
  if (!stacks.has(potionItemId)) throw new Error(`A poção das regras de expedição não existe no inventário ${inventory.version}: ${potionItemId}.`);
  for (const location of locations) {
    for (const drop of dropsOf(location)) {
      const known = drop.kind === "stack" ? stacks.has(drop.itemId) : equipment.has(drop.definitionId);
      if (!known) {
        const id = drop.kind === "stack" ? drop.itemId : drop.definitionId;
        throw new Error(`A localidade ${location.id} sorteia um item fora do inventário ${inventory.version}: ${id}.`);
      }
    }
  }
}

/**
 * Valida o catálogo de mundo contra o conteúdo de combate e as localidades vigentes, e os drops contra o inventário atual.
 * Roda quando o módulo é carregado, no boot: conteúdo inválido impede a API de subir.
 */
export function loadWorldContent(content: {
  readonly world: WorldCatalog;
  readonly combat: CombatContent;
  readonly locations: readonly WorldLocation[];
  readonly inventory: typeof currentInventoryContent;
  readonly potionItemId: string;
}): WorldCatalog {
  validateWorldCatalog(content.world, content.combat, content.locations);
  validateLocationDrops(content.locations, content.inventory, content.potionItemId);
  return content.world;
}

loadWorldContent({
  world: worldCatalog, combat: worldContent, locations: currentLocations, inventory: currentInventoryContent,
  potionItemId: worldExpeditionRules.potion.itemId,
});

const categories: ReadonlyMap<string, MonsterCategory> = new Map(worldCatalog.taxonomy.map(({ monsterId, category }) => [monsterId, category]));

/** Categoria do monstro na taxonomia de mundo; ausente para monstros que o catálogo não classifica (conteúdo histórico ou de teste). */
export function monsterCategory(monsterId: string): MonsterCategory | undefined {
  return categories.get(monsterId);
}
