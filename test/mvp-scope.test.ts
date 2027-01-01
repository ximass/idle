import { describe, expect, test } from "vitest";
import { currentContent, mvpSkillCatalog, rebalancedWorldCatalog, rebalancedContent } from "../packages/game-content/src/index.js";
import { validateWorldCatalog } from "../packages/game-engine/src/index.js";
import { classIds, type LocationDefinition, type MonsterCategory } from "../packages/game-types/src/index.js";

// Escopo do conteúdo do MVP (M4.06, `docs/conteudo/m406-catalogo.md`). O teste confere o conteúdo vigente, o que a API registra:
// `currentContent` (game-content) é a fonte única das localidades, do inventário, das profissões, dos NPCs e das missões que o
// `apps/api` usa, e `apps/api/test/region2-activity.test.ts` prova a identidade com os objetos da API. Um teste da raiz não
// importa `apps/api`: isso atravessaria a fronteira do monólito e carregaria NestJS e o banco só para contar conteúdo.

const { locations, inventory, professions, npc, enhancement, recycling, quests, combat } = currentContent;

function countByCategory(): Record<MonsterCategory, number> {
  const counts: Record<MonsterCategory, number> = { common: 0, elite: 0, boss: 0 };
  for (const { category } of rebalancedWorldCatalog.taxonomy) counts[category] += 1;
  return counts;
}

describe("escopo do conteúdo do MVP", () => {
  test("14 monstros pela taxonomia: 8 comuns, 4 elites e 2 chefes, todos no conteúdo de combate vigente", () => {
    expect(rebalancedWorldCatalog.taxonomy).toHaveLength(14);
    expect(countByCategory()).toEqual({ common: 8, elite: 4, boss: 2 });
    const ids = rebalancedWorldCatalog.taxonomy.map(({ monsterId }) => monsterId);
    expect(new Set(ids).size).toBe(14);
    expect(combat).toBe(rebalancedContent);
    expect(rebalancedContent.monsters.map(({ id }) => id).toSorted()).toEqual(ids.toSorted());
  });

  test("duas regiões que cobrem exatamente as localidades vigentes, cada uma em uma região só", () => {
    expect(rebalancedWorldCatalog.regions).toHaveLength(2);
    const regional = rebalancedWorldCatalog.regions.flatMap(({ locationIds }) => locationIds);
    expect(new Set(regional).size).toBe(regional.length);
    expect(regional.toSorted()).toEqual(locations.map(({ id }) => id).toSorted());
    for (const { locationIds } of rebalancedWorldCatalog.regions) expect(locationIds.length).toBeGreaterThan(0);
    expect(() => validateWorldCatalog(rebalancedWorldCatalog, rebalancedContent, locations)).not.toThrow();
  });

  test("exatamente uma dungeon entre as localidades vigentes, o Covil das Presas, e as demais são expedições solo", () => {
    const dungeons = locations.filter(({ mode }) => mode === "dungeon");
    expect(dungeons.map(({ id }) => id)).toEqual(["fang-den"]);
    const solo = locations.filter((location): location is LocationDefinition => location.mode === "solo");
    expect(solo).toHaveLength(locations.length - 1);
    expect(solo.map(({ id }) => id)).toEqual(
      ["green-fields", "eldoria-outskirts", "whispering-thicket", "mist-hollow", "hollow-oak-clearing"]);
    // Nunca dupla e sem localidade em trio de expedição (D-290): só a dungeon é de trio.
    expect(locations.some(({ mode }) => mode === "trio")).toBe(false);
  });

  test("60 habilidades de classe, 10 por classe, e o conteúdo de combate vigente as contém todas", () => {
    expect(mvpSkillCatalog.skills).toHaveLength(60);
    expect(new Set(mvpSkillCatalog.skills.map(({ id }) => id)).size).toBe(60);
    for (const classId of classIds) {
      expect(mvpSkillCatalog.skills.filter(({ owner }) => owner.classId === classId), classId).toHaveLength(10);
    }
    const inContent = new Set(rebalancedContent.skills.map(({ id }) => id));
    for (const { id } of mvpSkillCatalog.skills) expect(inContent.has(id), id).toBe(true);
    const classSkills = rebalancedContent.skills.filter(({ owner }) => owner.kind === "class");
    expect(classSkills.map(({ id }) => id).toSorted()).toEqual(mvpSkillCatalog.skills.map(({ id }) => id).toSorted());
  });

  test("de 40 a 60 equipamentos-base, sem repetição, no inventário atual", () => {
    const ids = inventory.equipment.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(40);
    expect(ids.length).toBeLessThanOrEqual(60);
    expect(inventory.version).toBe("inventory-0.1.0-experimental.8");
  });

  test("de 20 a 40 receitas de fabricação, sem repetição, no conteúdo de profissões atual", () => {
    const ids = professions.recipes.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(20);
    expect(ids.length).toBeLessThanOrEqual(40);
    expect(professions.inventoryVersion).toBe(inventory.version);
  });

  test("de 7 a 10 missões no catálogo, sem repetição, citando o inventário atual", () => {
    const ids = quests.quests.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(7);
    expect(ids.length).toBeLessThanOrEqual(10);
    expect(quests.inventoryVersion).toBe(inventory.version);
  });

  test("a Capital tem três NPCs: Mercador, Vendedor de receitas e Ferreiro, cada um com o catálogo vigente preenchido", () => {
    // D-340: o Mercador só compra itens da conta; não tem estoque à venda.
    expect(npc.merchant.sells).toEqual([]);
    expect(npc.merchant.stackPurchases.length).toBeGreaterThan(0);
    expect(npc.recipeVendor.offers.length).toBeGreaterThan(0);
    // O Ferreiro é o aprimoramento e a reciclagem; ambos citam o mesmo inventário e as regras de aprimoramento.
    expect(enhancement.inventoryVersion).toBe(inventory.version);
    expect(recycling.inventoryVersion).toBe(inventory.version);
    expect(npc.inventoryVersion).toBe(inventory.version);
    expect(npc.professionsVersion).toBe(professions.version);
    // Os três papéis são as chaves do catálogo de NPC e do Ferreiro; nenhum quarto NPC existe no MVP.
    expect(Object.keys(npc).filter((key) => key === "merchant" || key === "recipeVendor")).toHaveLength(2);
    expect(Object.keys(npc).filter((key) => !["version", "inventoryVersion", "professionsVersion", "merchant", "recipeVendor"].includes(key))).toEqual([]);
  });
});
