import type { EquipmentRarity, EquipmentSlot } from "./equipment.js";
import type { Bps } from "./stats.js";

/** Nível máximo de aprimoramento de uma instância (D-313): de +0 a +10. */
export const ENHANCEMENT_MAX_LEVEL = 10;

/** Fração do pó investido em sucessos devolvida na reciclagem, em BPS (D-315): 50%, arredondada para baixo. */
export const RECYCLING_INVESTED_DUST_RETURN_BPS = 5_000;

/**
 * Patamar de poder de um equipamento (seção 11.3), definido pelo nível mínimo do item na definição: o item pertence
 * ao último patamar cujo `minimumLevel` não excede o dele. O primeiro patamar começa no nível 1.
 */
export interface EquipmentTierBand {
  readonly minimumLevel: number;
}

/** Patamar das regras de aprimoramento: o multiplicador inteiro vale para o ouro e para o pó de cada tentativa. */
export interface EnhancementTier extends EquipmentTierBand {
  readonly costMultiplier: number;
}

/** Custo e chance da tentativa que mira `targetLevel`, no primeiro patamar (multiplicador 1). */
export interface EnhancementStep {
  /** Nível-alvo da tentativa, de 1 a `ENHANCEMENT_MAX_LEVEL`; a tentativa parte do nível atual `targetLevel - 1`. */
  readonly targetLevel: number;
  /** Chance de sucesso, constante por nível-alvo e sem proteção contra azar (D-313). */
  readonly successBps: Bps;
  /** Ouro consumido a cada tentativa, com sucesso ou falha. */
  readonly goldCost: bigint;
  /** Pó de aprimoramento consumido a cada tentativa, com sucesso ou falha; inteiro positivo. */
  readonly dustCost: number;
}

/** Regras versionadas de aprimoramento (D-313 e D-314). Os valores são experimentais até a M4.07. */
export interface EnhancementRules {
  readonly version: string;
  /** Catálogo de inventário que define o pó e os equipamentos aprimoráveis. */
  readonly inventoryVersion: string;
  /** Item empilhável consumido pelas tentativas. */
  readonly dustItemId: string;
  /** Bônus por nível de aprimoramento sobre os modificadores base, somado ao da raridade (D-314). */
  readonly bonusBpsPerLevel: Bps;
  readonly tiers: readonly EnhancementTier[];
  /** Uma entrada por nível-alvo, de 1 a `ENHANCEMENT_MAX_LEVEL`, em ordem crescente. */
  readonly steps: readonly EnhancementStep[];
}

/** Estado persistido na instância: nível e pó gasto nas tentativas bem-sucedidas (D-315). */
export interface EnhancementState {
  readonly level: number;
  readonly investedDust: bigint;
}

export interface EnhancementQuote {
  readonly currentLevel: number;
  readonly targetLevel: number;
  /** Índice do patamar do item nas regras, a partir de zero. */
  readonly tierIndex: number;
  readonly successBps: Bps;
  readonly goldCost: bigint;
  readonly dustCost: bigint;
}

export interface EnhancementAttempt {
  /** Roll externo, de 0 a 9.999; sucesso quando `roll < quote.successBps`. */
  readonly roll: number;
  readonly success: boolean;
  /** Custo e chance aplicados; o chamador debita ouro e pó nos dois resultados. */
  readonly quote: EnhancementQuote;
  /** Estado após a tentativa. A falha mantém nível e pó investido. */
  readonly state: EnhancementState;
}

/** Patamar das regras de reciclagem; o multiplicador inteiro vale para o pó base. */
export interface RecyclingTier extends EquipmentTierBand {
  readonly dustMultiplier: number;
}

/** Regras versionadas de reciclagem (D-315). Os valores são experimentais até a M4.07. */
export interface RecyclingRules {
  readonly version: string;
  readonly inventoryVersion: string;
  readonly dustItemId: string;
  readonly tiers: readonly RecyclingTier[];
  /** Pó base de um item do primeiro patamar, por raridade; o patamar multiplica. */
  readonly baseDust: Readonly<Record<EquipmentRarity, number>>;
  /** Fração do pó investido em sucessos devolvida, arredondada para baixo; abaixo de 100%. */
  readonly investedDustReturnBps: Bps;
}

/** Instância de equipamento como a reciclagem a enxerga. */
export interface RecyclingCandidate {
  readonly id: string;
  readonly slot: EquipmentSlot;
  readonly rarity: EquipmentRarity;
  /** Nível mínimo da definição da instância. */
  readonly minimumLevel: number;
  readonly enhancementLevel: number;
  readonly investedDust: bigint;
  readonly equipped: boolean;
}

export interface RecyclingEntryQuote {
  readonly id: string;
  readonly tierIndex: number;
  readonly baseDust: bigint;
  /** Fração do pó investido em sucessos, arredondada para baixo. */
  readonly returnedDust: bigint;
  readonly dust: bigint;
}

export interface RecyclingQuote {
  readonly entries: readonly RecyclingEntryQuote[];
  readonly totalDust: bigint;
}

/**
 * Regra de reciclagem automática salva pela conta (D-316), aplicada sob demanda. Um item casa quando atende a todos
 * os critérios; itens equipados nunca casam.
 */
export interface RecyclingRule {
  /** Raridade máxima, inclusive. */
  readonly maxRarity: EquipmentRarity;
  /** Nível mínimo do item até este valor, inclusive. */
  readonly maxMinimumLevel: number;
  /** Quando presente, apenas itens deste slot. */
  readonly slot?: EquipmentSlot;
  /** Incluir itens aprimorados (+1 ou mais). O padrão da interface é `false`. */
  readonly includeEnhanced: boolean;
}

/** Subconjunto estrutural do catálogo de inventário usado pelo aprimoramento, pela reciclagem e pelos NPCs. */
export interface EnhancementItemCatalog {
  readonly version: string;
  readonly stackIds: readonly string[];
  readonly equipment: readonly { readonly id: string; readonly minimumLevel: number }[];
}
