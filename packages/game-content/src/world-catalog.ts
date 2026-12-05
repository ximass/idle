import type { MonsterCategory, MonsterTaxonomyEntry, WorldCatalog } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";

// Taxonomia dos 14 monstros e regiões (D-232, D-333, `docs/conteudo/m406-catalogo.md`, seção 2).
// A contagem inclui a dungeon: 8 comuns, 4 elites e 2 chefes. Categoria e família ficam fora de `MonsterDefinition`.

function entry(monsterId: string, category: MonsterCategory, family: string): MonsterTaxonomyEntry {
  return { monsterId, category, family };
}

export const worldCatalog = freezeFixture<WorldCatalog>({
  version: "world-0.1.0-experimental.1",
  contentVersion: "0.1.0-experimental.13",
  taxonomy: [
    entry("wild-wolf", "common", "beast"),
    entry("wild-boar", "common", "beast"),
    entry("den-wolf", "common", "beast"),
    entry("bristleback-boar", "elite", "beast"),
    entry("ancient-tusk", "boss", "beast"),
    entry("forest-bear", "common", "beast"),
    entry("giant-spider", "common", "insectoid"),
    entry("bandit-lurker", "common", "humanoid"),
    entry("wandering-wisp", "common", "undead"),
    entry("bone-warden", "common", "undead"),
    entry("veiled-weaver", "elite", "insectoid"),
    entry("outlaw-captain", "elite", "humanoid"),
    entry("grieving-banshee", "elite", "undead"),
    entry("hollow-oak-guardian", "boss", "elemental"),
  ],
  regions: [
    { id: "starting-region", locationIds: ["green-fields", "fang-den"] },
    { id: "eldoria-wood", locationIds: ["eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing"] },
  ],
});
