import {
  classGearInventoryContent, classGearProfessionsContent, currentInventoryContent, dungeonInventoryContent, enhancementInventoryContent,
  enhancementRules, enhancementRulesCatalogs, equipmentTierMinimumLevels, experimentalInventoryCatalogs, experimentalInventoryContent,
  gearInventoryContent, npcCatalog, npcProfessionsContent, professionsContent, professionsInventoryContent, recyclingRules,
  regionTwoAccessoryIds, regionTwoEnhancementRules, regionTwoInventoryContent, regionTwoNpcCatalog, regionTwoProfessionsContent,
  regionTwoRecyclingRules, regionTwoStackIds,
} from "@medieval-rpg/game-content";
import {
  equipmentTierIndex, npcEquipmentPurchasePrice, quoteEnhancement, quoteRecycling, validateEnhancementRules, validateNpcCatalog,
  validateProfessionContent, validateRecyclingRules,
} from "@medieval-rpg/game-engine";
import { classIds, equipmentRarities } from "@medieval-rpg/game-types";
import { describe, expect, test } from "vitest";
import { regionTwoCraftingRunner, regionTwoGatheringRunner } from "../src/activities/profession-runner.js";
import { capitalContent, validateDustSources } from "../src/economy/capital-content.js";
import { equipmentDefinition, instanceModifiers } from "../src/economy/equipment-definition.js";

const dust = regionTwoEnhancementRules.dustItemId;
const newRecipeIds = [
  "distill-moonbloom-essence", "brew-concentrated-potion", "brew-potion-reserve", "cast-thornwood-ring", "carve-bramble-necklace",
  "cast-outlaw-signet", "cut-moonlit-pendant", "forge-heartwood-amulet", "forge-heartwood-ring", "smelt-silver-ingot",
  "forge-iron-longsword", "saw-ironwood-plank", "craft-enchanted-grimoire", "weave-silk-cloth", "sew-leather-jerkin",
];
const newMaterials = [
  "silver-ore", "silver-ingot", "ironwood-log", "ironwood-plank", "moonbloom", "moonbloom-essence", "spider-silk", "silk-cloth",
  "bear-hide", "hollow-oak-fragment",
];
const accessories = [
  { id: "thornwood-ring", slot: "ring", minimumLevel: 12 },
  { id: "bramble-necklace", slot: "neck", minimumLevel: 12 },
  { id: "outlaw-signet", slot: "ring", minimumLevel: 15 },
  { id: "moonlit-pendant", slot: "neck", minimumLevel: 16 },
  { id: "heartwood-amulet", slot: "neck", minimumLevel: 19 },
  { id: "heartwood-ring", slot: "ring", minimumLevel: 19 },
] as const;

describe("catálogo inventory-0.1.0-experimental.8", () => {
  test("é o catálogo atual, o último do registro, e tem 58 equipamentos-base e 10 materiais novos", () => {
    expect(regionTwoInventoryContent.version).toBe("inventory-0.1.0-experimental.8");
    expect(currentInventoryContent).toBe(regionTwoInventoryContent);
    expect(experimentalInventoryCatalogs.at(-1)).toBe(regionTwoInventoryContent);
    expect(experimentalInventoryCatalogs.at(-2)).toBe(enhancementInventoryContent);
    expect(new Set(experimentalInventoryCatalogs.map(({ version }) => version)).size).toBe(experimentalInventoryCatalogs.length);
    expect(regionTwoInventoryContent.equipment).toHaveLength(58);
    expect(new Set(regionTwoInventoryContent.equipment.map(({ id }) => id)).size).toBe(58);
    expect(regionTwoInventoryContent.stackIds).toEqual([...enhancementInventoryContent.stackIds, ...newMaterials]);
    expect(regionTwoStackIds).toEqual(newMaterials);
    expect(new Set(regionTwoInventoryContent.stackIds).size).toBe(regionTwoInventoryContent.stackIds.length);
    expect(regionTwoInventoryContent.stackIds).toContain(dust);
    expect(regionTwoInventoryContent.rarityBonusBps).toEqual(enhancementInventoryContent.rarityBonusBps);
    expect(regionTwoInventoryContent.rarityRounding).toBe("nearest");
    expect(Object.isFrozen(regionTwoInventoryContent)).toBe(true);
  });

  test("os seis acessórios servem a todas as classes, têm atributos e ficam no patamar 3", () => {
    expect(regionTwoAccessoryIds).toEqual(accessories.map(({ id }) => id));
    for (const { id, slot, minimumLevel } of accessories) {
      const definition = regionTwoInventoryContent.equipment.find((item) => item.id === id);
      expect(definition, id).toMatchObject({ slot, minimumLevel, classes: [...classIds] });
      expect(definition?.modifiers?.length ?? 0, id).toBeGreaterThanOrEqual(2);
      expect(definition?.weaponId, id).toBeUndefined();
      // Patamar 3 de aprimoramento, reciclagem e preço de NPC: sem patamar novo.
      expect(equipmentTierIndex(regionTwoEnhancementRules.tiers, minimumLevel), id).toBe(2);
      expect(equipmentTierIndex(regionTwoRecyclingRules.tiers, minimumLevel), id).toBe(2);
      expect(equipmentTierIndex(regionTwoNpcCatalog.merchant.equipmentPurchases, minimumLevel), id).toBe(2);
    }
    expect(Math.min(...accessories.map(({ minimumLevel }) => minimumLevel))).toBeGreaterThanOrEqual(equipmentTierMinimumLevels[2]);
  });

  test("preserva as definições do catálogo .7 e as versões históricas não mudam", () => {
    const previous = enhancementInventoryContent.equipment;
    expect(regionTwoInventoryContent.equipment.slice(0, previous.length)).toEqual(previous);
    expect(regionTwoInventoryContent.equipment.slice(previous.length).map(({ id }) => id)).toEqual(regionTwoAccessoryIds);
    const sizes = [experimentalInventoryContent, dungeonInventoryContent, gearInventoryContent, professionsInventoryContent, classGearInventoryContent, enhancementInventoryContent]
      .map(({ version, equipment, stackIds }) => [version, equipment.length, stackIds.length]);
    expect(sizes).toEqual([
      ["inventory-0.1.0-experimental.2", 4, 4],
      ["inventory-0.1.0-experimental.3", 6, 5],
      ["inventory-0.1.0-experimental.4", 34, 5],
      ["inventory-0.1.0-experimental.5", 34, 17],
      ["inventory-0.1.0-experimental.6", 52, 17],
      ["inventory-0.1.0-experimental.7", 52, 18],
    ]);
    expect(enhancementInventoryContent.stackIds.some((itemId) => newMaterials.includes(itemId))).toBe(false);
    expect(enhancementInventoryContent.equipment.some(({ id }) => regionTwoAccessoryIds.includes(id))).toBe(false);
  });

  test("instâncias de catálogos antigos continuam resolvendo seus atributos, com e sem aprimoramento", () => {
    for (const catalog of experimentalInventoryCatalogs) {
      for (const item of catalog.equipment) {
        const base = { definitionId: item.id, definitionVersion: catalog.version, rarity: "uncommon" as const };
        expect(equipmentDefinition(base), `${catalog.version} ${item.id}`).toBe(item);
        expect(instanceModifiers(base), `${catalog.version} ${item.id}`).toBeDefined();
        for (const rules of enhancementRulesCatalogs) {
          expect(instanceModifiers({ ...base, enhancementLevel: 5, enhancementRulesVersion: rules.version }), rules.version).toBeDefined();
        }
      }
    }
    // Um acessório novo não existe nas versões antigas, e uma instância antiga nunca vira uma do .8.
    expect(equipmentDefinition({ definitionId: "thornwood-ring", definitionVersion: enhancementInventoryContent.version })).toBeUndefined();
    expect(equipmentDefinition({ definitionId: "thornwood-ring", definitionVersion: regionTwoInventoryContent.version })).toBeDefined();
    // Item existente: o .8 e o .7 resolvem os mesmos atributos.
    const axe = { definitionId: "iron-axe", rarity: "rare" as const, enhancementLevel: 4, enhancementRulesVersion: enhancementRules.version };
    expect(instanceModifiers({ ...axe, definitionVersion: regionTwoInventoryContent.version }))
      .toEqual(instanceModifiers({ ...axe, definitionVersion: enhancementInventoryContent.version }));
  });
});

describe("professions-0.1.0-experimental.4", () => {
  test("acrescenta 3 nós e 15 receitas por nível (39 no total) no catálogo .8", () => {
    expect(regionTwoProfessionsContent.version).toBe("professions-0.1.0-experimental.4");
    expect(regionTwoProfessionsContent.inventoryVersion).toBe(regionTwoInventoryContent.version);
    expect(() => validateProfessionContent(regionTwoProfessionsContent, regionTwoInventoryContent)).not.toThrow();
    expect(regionTwoProfessionsContent.recipes).toHaveLength(39);
    expect(regionTwoProfessionsContent.gatheringNodes).toHaveLength(9);
    expect(regionTwoProfessionsContent.recipes.slice(-15).map(({ id }) => id)).toEqual(newRecipeIds);
    expect(new Set(regionTwoProfessionsContent.recipes.map(({ id }) => id)).size).toBe(39);
    const byProfession = Object.fromEntries(["alchemy", "jewelcrafting", "blacksmithing", "carpentry", "tailoring"].map((id) => [
      id, regionTwoProfessionsContent.recipes.filter(({ professionId }) => professionId === id).length,
    ]));
    expect(byProfession).toEqual({ alchemy: 4, jewelcrafting: 8, blacksmithing: 10, carpentry: 9, tailoring: 8 });
    expect(Object.isFrozen(regionTwoProfessionsContent)).toBe(true);
  });

  test("as 15 receitas novas são aprendidas por nível, sem starter nem origem de NPC", () => {
    for (const recipe of regionTwoProfessionsContent.recipes.slice(-15)) {
      expect(recipe.unlockLevel, recipe.id).toBe(recipe.minimumLevel);
      expect(recipe.starter, recipe.id).toBeUndefined();
      expect(recipe.origin, recipe.id).toBeUndefined();
    }
    expect(regionTwoProfessionsContent.recipes.filter(({ origin }) => origin === "npc")).toHaveLength(4);
  });

  test("os nós são um por profissão de coleta, com materiais do terceiro patamar", () => {
    expect(regionTwoProfessionsContent.gatheringNodes.slice(-3).map(({ id, professionId, minimumLevel, cycleMs, yield: output }) => (
      [id, professionId, minimumLevel, cycleMs, output.itemId]
    ))).toEqual([
      ["eldoria-outskirts:moonbloom-glade", "herbalism", 6, 45_000, "moonbloom"],
      ["whispering-thicket:silver-seam", "mining", 8, 60_000, "silver-ore"],
      ["whispering-thicket:ironwood-copse", "woodcutting", 8, 60_000, "ironwood-log"],
    ]);
  });

  test("os acessórios de cerne também são fabricados com fragmentos do Carvalho Oco", () => {
    for (const id of ["forge-heartwood-amulet", "forge-heartwood-ring"]) {
      const recipe = regionTwoProfessionsContent.recipes.find((candidate) => candidate.id === id);
      expect(recipe?.ingredients[0]).toEqual({ itemId: "hollow-oak-fragment", quantity: 80 });
      expect(recipe?.product).toMatchObject({ kind: "equipment", rarity: "rare" });
    }
  });

  test("nenhum nó e nenhuma receita produz o pó de aprimoramento", () => {
    for (const node of regionTwoProfessionsContent.gatheringNodes) {
      expect(node.yield.itemId).not.toBe(dust);
      expect(node.bonusDrop?.itemId).not.toBe(dust);
    }
    for (const { product } of regionTwoProfessionsContent.recipes) expect(product.kind === "stack" ? product.itemId : "").not.toBe(dust);
    expect(() => validateDustSources(dust, [regionTwoGatheringRunner, regionTwoCraftingRunner])).not.toThrow();
  });

  test("as versões históricas .1 a .3 continuam inalteradas", () => {
    expect([professionsContent, classGearProfessionsContent, npcProfessionsContent].map(({ version, inventoryVersion, recipes, gatheringNodes }) => (
      [version, inventoryVersion, recipes.length, gatheringNodes.length]
    ))).toEqual([
      ["professions-0.1.0-experimental.1", "inventory-0.1.0-experimental.5", 14, 6],
      ["professions-0.1.0-experimental.2", "inventory-0.1.0-experimental.6", 20, 6],
      ["professions-0.1.0-experimental.3", "inventory-0.1.0-experimental.7", 24, 6],
    ]);
    expect(regionTwoProfessionsContent.recipes.slice(0, 24)).toEqual(npcProfessionsContent.recipes);
  });

  test("os executores novos têm ID próprio e validam no boot", () => {
    expect(regionTwoGatheringRunner.id).toBe("gathering:professions-0.1.0-experimental.4:professions-engine-0.1.0-experimental.1");
    expect(regionTwoCraftingRunner.id).toBe("crafting:professions-0.1.0-experimental.4:professions-engine-0.1.0-experimental.1");
    expect(regionTwoCraftingRunner.content).toBe(regionTwoProfessionsContent);
    expect(capitalContent.professions).toBe(regionTwoProfessionsContent);
  });
});

describe("npc-0.1.0-experimental.2", () => {
  test("passa na validação e na arbitragem com o catálogo .8, as profissões .4 e as regras .2", () => {
    expect(regionTwoNpcCatalog.version).toBe("npc-0.1.0-experimental.2");
    expect(regionTwoNpcCatalog.inventoryVersion).toBe(regionTwoInventoryContent.version);
    expect(regionTwoNpcCatalog.professionsVersion).toBe(regionTwoProfessionsContent.version);
    expect(() => validateNpcCatalog(regionTwoNpcCatalog, regionTwoInventoryContent, regionTwoProfessionsContent, regionTwoEnhancementRules)).not.toThrow();
    expect(capitalContent.npc.version).toBe("npc-0.1.0-experimental.3");
    expect(capitalContent.npc.merchant.sells).toEqual([]);
    expect(capitalContent.npc.merchant.stackPurchases).toEqual(regionTwoNpcCatalog.merchant.stackPurchases);
    expect(capitalContent.npc.merchant.equipmentPurchases).toEqual(regionTwoNpcCatalog.merchant.equipmentPurchases);
    expect(capitalContent.npc.recipeVendor).toEqual(regionTwoNpcCatalog.recipeVendor);
  });

  test("o Mercador compra nove materiais novos, não vende nenhum e não compra o fragmento nem o pó", () => {
    const { merchant } = regionTwoNpcCatalog;
    expect(merchant.sells).toEqual(npcCatalog.merchant.sells);
    expect(merchant.stackPurchases.slice(0, npcCatalog.merchant.stackPurchases.length)).toEqual(npcCatalog.merchant.stackPurchases);
    expect(merchant.stackPurchases.slice(npcCatalog.merchant.stackPurchases.length).map(({ itemId, priceGold }) => [itemId, priceGold])).toEqual([
      ["silver-ore", 5n], ["silver-ingot", 25n], ["ironwood-log", 5n], ["ironwood-plank", 13n], ["moonbloom", 4n],
      ["moonbloom-essence", 16n], ["spider-silk", 4n], ["silk-cloth", 16n], ["bear-hide", 4n],
    ]);
    const bought = new Set(merchant.stackPurchases.map(({ itemId }) => itemId));
    const sold = new Set(merchant.sells.map(({ itemId }) => itemId));
    for (const itemId of newMaterials) expect(sold.has(itemId), itemId).toBe(false);
    expect(bought.has("hollow-oak-fragment")).toBe(false);
    expect(bought.has(dust)).toBe(false);
    expect(merchant.equipmentPurchases).toEqual(npcCatalog.merchant.equipmentPurchases);
    expect(regionTwoNpcCatalog.recipeVendor).toEqual(npcCatalog.recipeVendor);
  });

  test("fabricar equipamento novo para revender ao Mercador nunca dá lucro", () => {
    const unit = new Map([...regionTwoNpcCatalog.merchant.sells, ...regionTwoNpcCatalog.merchant.stackPurchases].map(({ itemId, priceGold }) => [itemId, priceGold]));
    // Insumos pelo preço mais alto que o jogador teria no Mercador; o fragmento de chefe não tem preço (conta zero).
    const worth = (itemId: string) => unit.get(itemId) ?? 0n;
    const levels = new Map(regionTwoInventoryContent.equipment.map(({ id, minimumLevel }) => [id, minimumLevel]));
    const equipmentRecipes = regionTwoProfessionsContent.recipes.slice(-15).filter(({ product }) => product.kind === "equipment");
    expect(equipmentRecipes).toHaveLength(9);
    for (const recipe of equipmentRecipes) {
      if (recipe.product.kind !== "equipment") continue;
      const cost = recipe.ingredients.reduce((sum, { itemId, quantity }) => sum + worth(itemId) * BigInt(quantity), recipe.goldCost);
      const resale = npcEquipmentPurchasePrice(regionTwoNpcCatalog, levels.get(recipe.product.definitionId) ?? 0, recipe.product.rarity);
      expect(cost, recipe.id).toBeGreaterThan(resale);
    }
  });

  test("a versão .1 do catálogo do Mercador continua inalterada", () => {
    expect(npcCatalog.version).toBe("npc-0.1.0-experimental.1");
    expect(npcCatalog.inventoryVersion).toBe(enhancementInventoryContent.version);
    expect(npcCatalog.professionsVersion).toBe(npcProfessionsContent.version);
    expect(npcCatalog.merchant.stackPurchases).toHaveLength(14);
    expect(() => validateNpcCatalog(npcCatalog, enhancementInventoryContent, npcProfessionsContent, enhancementRules)).not.toThrow();
  });
});

describe("regras de aprimoramento e de reciclagem .2", () => {
  test("apontam para o catálogo .8, validam e repetem os números da versão .1", () => {
    expect(regionTwoEnhancementRules.version).toBe("enhancement-0.1.0-experimental.2");
    expect(regionTwoRecyclingRules.version).toBe("recycling-0.1.0-experimental.2");
    expect(regionTwoEnhancementRules.inventoryVersion).toBe(regionTwoInventoryContent.version);
    expect(regionTwoRecyclingRules.inventoryVersion).toBe(regionTwoInventoryContent.version);
    expect(() => validateEnhancementRules(regionTwoEnhancementRules, regionTwoInventoryContent)).not.toThrow();
    expect(() => validateRecyclingRules(regionTwoRecyclingRules, regionTwoInventoryContent, regionTwoEnhancementRules)).not.toThrow();
    const { version: _a, inventoryVersion: _b, ...enhancementNumbers } = enhancementRules;
    const { version: _c, inventoryVersion: _d, ...newEnhancementNumbers } = regionTwoEnhancementRules;
    expect(newEnhancementNumbers).toEqual(enhancementNumbers);
    const { version: _e, inventoryVersion: _f, ...recyclingNumbers } = recyclingRules;
    const { version: _g, inventoryVersion: _h, ...newRecyclingNumbers } = regionTwoRecyclingRules;
    expect(newRecyclingNumbers).toEqual(recyclingNumbers);
    expect(regionTwoEnhancementRules.tiers.map(({ minimumLevel }) => minimumLevel)).toEqual([...equipmentTierMinimumLevels]);
    expect(enhancementRulesCatalogs).toEqual([enhancementRules, regionTwoEnhancementRules]);
    expect(capitalContent.enhancement).toBe(regionTwoEnhancementRules);
    expect(capitalContent.recycling).toBe(regionTwoRecyclingRules);
  });

  test("as versões .1 continuam inalteradas, no catálogo .7", () => {
    expect(enhancementRules.version).toBe("enhancement-0.1.0-experimental.1");
    expect(enhancementRules.inventoryVersion).toBe(enhancementInventoryContent.version);
    expect(recyclingRules.version).toBe("recycling-0.1.0-experimental.1");
    expect(recyclingRules.inventoryVersion).toBe(enhancementInventoryContent.version);
  });

  test("os acessórios novos têm cotação de aprimoramento e de reciclagem no patamar 3, em todas as raridades", () => {
    for (const { minimumLevel } of accessories) {
      const first = quoteEnhancement(regionTwoEnhancementRules, minimumLevel, 0);
      expect(first.goldCost).toBe(5n * 6n);
      expect(first.dustCost).toBe(2n * 6n);
      for (const [index, rarity] of equipmentRarities.entries()) {
        const { entries } = quoteRecycling(regionTwoRecyclingRules, [{
          id: `item-${index}`, slot: "ring", rarity, minimumLevel, enhancementLevel: 0, investedDust: 0n, equipped: false,
        }]);
        // Pó base da raridade (3, 6, 12, 24, 48) multiplicado por 6 no patamar 3.
        expect(entries[0]?.tierIndex).toBe(2);
        expect(entries[0]?.baseDust, rarity).toBe(BigInt(3 * 2 ** index) * 6n);
      }
    }
  });
});
