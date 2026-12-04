import type { NpcCatalog, NpcEquipmentPurchaseTier } from "@medieval-rpg/game-types";
import { equipmentTierMinimumLevels } from "./enhancement.js";
import { freezeFixture } from "./experimental.js";
import { enhancementInventoryContent } from "./experimental-inventory.js";
import { npcProfessionsContent } from "./professions.js";

/**
 * Preço de compra de equipamentos pelo Mercador, em ouro por unidade, por patamar e raridade. Heurística experimental
 * (M4.02, D-317): conservadora, para que o piso de preço do mercado entre jogadores (M4.03) fique baixo e a emissão de
 * ouro por vendas ao NPC seja pequena frente a cerca de 400 a 600 de ouro por personagem-hora das expedições. No
 * patamar 1, Comum 6 e as raridades seguintes ~2,5x cada; os patamares 2 e 3 multiplicam por 3 e por 6. O
 * aprimoramento não altera o preço: vender um item aprimorado ao NPC não devolve o investimento.
 */
const tierOnePrices = { common: 6n, uncommon: 15n, rare: 40n, epic: 100n, legendary: 250n } as const;
const tierMultipliers = [1n, 3n, 6n] as const;

const equipmentPurchases: readonly NpcEquipmentPurchaseTier[] = equipmentTierMinimumLevels.map((minimumLevel, index) => {
  const multiplier = tierMultipliers[index] ?? 1n;
  return {
    minimumLevel,
    priceGold: {
      common: tierOnePrices.common * multiplier,
      uncommon: tierOnePrices.uncommon * multiplier,
      rare: tierOnePrices.rare * multiplier,
      epic: tierOnePrices.epic * multiplier,
      legendary: tierOnePrices.legendary * multiplier,
    },
  };
});

/**
 * Catálogo de NPCs da M4.02 (D-317). O Mercador vende a poção menor de vida e os materiais básicos do patamar 1 por preço
 * fixo e compra materiais e equipamentos por menos: todo item negociado nos dois sentidos é comprado por menos de 40% do
 * que é vendido, e os refinos são comprados abaixo do custo dos insumos vendidos pelo NPC, o que a validação exige
 * (`validateNpcCatalog`). O Pó de aprimoramento não é vendido nem comprado (D-315). O vendedor de receitas vende as
 * quatro receitas de origem `npc`, por 60 a 150 de ouro, de 3 a 10 vezes o ouro de uma fabricação. Valores
 * experimentais, calibrados na M4.07.
 */
export const npcCatalog = freezeFixture<NpcCatalog>({
  version: "npc-0.1.0-experimental.1",
  inventoryVersion: enhancementInventoryContent.version,
  professionsVersion: npcProfessionsContent.version,
  merchant: {
    sells: [
      { itemId: "minor-health-potion", priceGold: 8n },
      { itemId: "copper-ore", priceGold: 4n },
      { itemId: "pine-log", priceGold: 4n },
      { itemId: "silverleaf", priceGold: 3n },
      { itemId: "flax-fiber", priceGold: 3n },
    ],
    stackPurchases: [
      // Matérias-primas básicas vendidas pelo NPC: compra abaixo de 40% do preço de venda.
      { itemId: "copper-ore", priceGold: 1n },
      { itemId: "pine-log", priceGold: 1n },
      { itemId: "silverleaf", priceGold: 1n },
      { itemId: "flax-fiber", priceGold: 1n },
      // Matérias-primas do patamar seguinte e drops de combate, que o NPC não vende.
      { itemId: "iron-ore", priceGold: 3n },
      { itemId: "oak-log", priceGold: 3n },
      { itemId: "boar-tusk", priceGold: 3n },
      { itemId: "wolf-pelt", priceGold: 3n },
      // Refinos: acima dos insumos vendidos (o jogador ganha pelo trabalho) e abaixo do custo de comprá-los do NPC.
      { itemId: "copper-ingot", priceGold: 4n },
      { itemId: "pine-plank", priceGold: 3n },
      { itemId: "linen-cloth", priceGold: 4n },
      { itemId: "iron-ingot", priceGold: 15n },
      { itemId: "oak-plank", priceGold: 8n },
      { itemId: "tanned-leather", priceGold: 9n },
    ],
    equipmentPurchases,
  },
  recipeVendor: {
    offers: [
      { recipeId: "sew-linen-hood", priceGold: 60n },
      { recipeId: "sew-leather-trousers", priceGold: 90n },
      { recipeId: "forge-iron-cap", priceGold: 100n },
      { recipeId: "forge-chainmail-leggings", priceGold: 150n },
    ],
  },
});
