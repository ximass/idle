import type { EquipmentRarity } from "./equipment.js";
import type { EquipmentTierBand } from "./enhancement.js";

/** Preço fixo em ouro, por unidade, de um item empilhável. */
export interface NpcStackPrice {
  readonly itemId: string;
  readonly priceGold: bigint;
}

/** Preço de compra de equipamento por patamar (nível mínimo do item) e raridade; o aprimoramento não altera o preço. */
export interface NpcEquipmentPurchaseTier extends EquipmentTierBand {
  readonly priceGold: Readonly<Record<EquipmentRarity, bigint>>;
}

/** Receita vendida pelo vendedor de receitas, por um preço fixo em ouro (D-317). */
export interface NpcRecipeOffer {
  readonly recipeId: string;
  readonly priceGold: bigint;
}

/**
 * Catálogo versionado dos NPCs da Capital (D-317). O Ferreiro presta serviços de aprimoramento e reciclagem pelas
 * regras próprias e não tem preços aqui. Os valores são experimentais até a M4.07.
 */
export interface NpcCatalog {
  readonly version: string;
  /** Catálogo de inventário que define os itens citados. */
  readonly inventoryVersion: string;
  /** Conteúdo de profissões que define as receitas vendidas. */
  readonly professionsVersion: string;
  readonly merchant: {
    /** Itens que o Mercador vende ao jogador. O pó de aprimoramento nunca é vendido (D-315). */
    readonly sells: readonly NpcStackPrice[];
    /** Itens empilháveis que o Mercador compra do jogador. */
    readonly stackPurchases: readonly NpcStackPrice[];
    /** Equipamentos que o Mercador compra, por patamar em ordem crescente de nível mínimo. */
    readonly equipmentPurchases: readonly NpcEquipmentPurchaseTier[];
  };
  readonly recipeVendor: {
    readonly offers: readonly NpcRecipeOffer[];
  };
}
