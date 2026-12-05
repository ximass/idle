import type { EnhancementRules, EnhancementStep, RecyclingRules } from "@medieval-rpg/game-types";
import { freezeFixture } from "./experimental.js";
import { enhancementInventoryContent, regionTwoInventoryContent } from "./experimental-inventory.js";

/** Item empilhável consumido pelo aprimoramento e devolvido pela reciclagem (D-315). */
export const enhancementDustItemId = "enhancement-dust";

/**
 * Patamares de equipamento pelo nível mínimo da definição: 1 a 5 (armas iniciais e armaduras básicas), 6 a 9 (armas de
 * patamar 2, escudos, joias e armaduras de classe) e 10 em diante (armas de classe). Compartilhado pelo aprimoramento,
 * pela reciclagem e pela compra de equipamentos do Mercador.
 */
export const equipmentTierMinimumLevels = Object.freeze([1, 6, 10] as const);

/**
 * Tabela "dura" de D-313: chance de sucesso por nível-alvo, de +1 a +10, em BPS. Constante por nível-alvo, sem
 * proteção contra azar. O número esperado de tentativas por etapa é 1 / p: de 1,0 em +1 a 12,5 em +10.
 */
const successBps = [10_000, 8_500, 7_000, 5_500, 4_500, 3_500, 2_500, 1_800, 1_200, 800] as const;

/**
 * Heurística de custo (experimental, M4.07): no primeiro patamar o ouro e o pó crescem devagar nas primeiras etapas, para
 * o jogador novo experimentar sem custo relevante, e aceleram nas últimas, onde a chance baixa multiplica o gasto
 * esperado. Os valores abaixo são por tentativa e valem para o patamar 1; os patamares 2 e 3 multiplicam por 3 e por 6.
 * Gasto esperado de +0 a +10 no patamar 1: cerca de 4.000 de ouro e 415 de pó. Ouro por tentativa: +1 custa 5.
 * Pó por tentativa: +1 e +2 custam 2 cada; reciclar um item Comum do patamar 1 rende 3, o que cobre de uma a duas
 * tentativas iniciais.
 */
const baseGold = [5n, 8n, 12n, 20n, 30n, 45n, 65n, 90n, 120n, 160n] as const;
const baseDust = [2, 2, 3, 3, 4, 5, 7, 9, 12, 16] as const;
const tierMultipliers = [1, 3, 6] as const;

const steps: readonly EnhancementStep[] = successBps.map((chance, index) => ({
  targetLevel: index + 1,
  successBps: chance,
  goldCost: baseGold[index] ?? 0n,
  dustCost: baseDust[index] ?? 0,
}));

/**
 * Regras de aprimoramento da M4.02 (D-313 e D-314): +0 a +10, +400 BPS por nível sobre os modificadores base, somados ao
 * bônus de raridade. Chances da tabela aprovada; custos, multiplicadores de patamar e bônus por nível são
 * experimentais.
 */
export const enhancementRules = freezeFixture<EnhancementRules>({
  version: "enhancement-0.1.0-experimental.1",
  inventoryVersion: enhancementInventoryContent.version,
  dustItemId: enhancementDustItemId,
  bonusBpsPerLevel: 400,
  tiers: equipmentTierMinimumLevels.map((minimumLevel, index) => ({ minimumLevel, costMultiplier: tierMultipliers[index] ?? 1 })),
  steps,
});

/**
 * Regras de aprimoramento da região 2 (M4.06.d): as mesmas chances, custos, patamares e bônus da versão `.1`, apontando
 * para o catálogo de inventário `.8`. Os seis acessórios novos (nível mínimo de 12 a 19) caem no patamar 3, que vale do
 * nível 10 em diante, então nenhum patamar novo é necessário. Como os números não mudam, os atributos de itens
 * aprimorados pelas regras `.1` são idênticos aos das regras `.2`.
 */
export const regionTwoEnhancementRules = freezeFixture<EnhancementRules>({
  ...enhancementRules,
  version: "enhancement-0.1.0-experimental.2",
  inventoryVersion: regionTwoInventoryContent.version,
});

/**
 * Todas as versões das regras de aprimoramento, da mais antiga à atual (a última). A instância aprimorada guarda a
 * versão que definiu o bônus (`equipment_instances.enhancement_rules_version`) e seus atributos são sempre resolvidos
 * por ela: regras novas entram como nova entrada e as anteriores nunca mudam, como nos catálogos de inventário e nos
 * executores históricos.
 */
export const enhancementRulesCatalogs: readonly EnhancementRules[] = Object.freeze([enhancementRules, regionTwoEnhancementRules]);

/**
 * Regras de reciclagem da M4.02 (D-315). Pó base de um item do patamar 1: Comum 3, dobrando a cada raridade (6, 12, 24 e
 * 48); os patamares 2 e 3 multiplicam por 3 e por 6, como o custo de aprimoramento, de modo que um item Comum de qualquer
 * patamar rende cerca de uma tentativa e meia das etapas iniciais do mesmo patamar. Devolve 50% do pó gasto em
 * sucessos, arredondado para baixo. Os valores são experimentais.
 */
export const recyclingRules = freezeFixture<RecyclingRules>({
  version: "recycling-0.1.0-experimental.1",
  inventoryVersion: enhancementInventoryContent.version,
  dustItemId: enhancementDustItemId,
  tiers: equipmentTierMinimumLevels.map((minimumLevel, index) => ({ minimumLevel, dustMultiplier: tierMultipliers[index] ?? 1 })),
  baseDust: { common: 3, uncommon: 6, rare: 12, epic: 24, legendary: 48 },
  investedDustReturnBps: 5_000,
});

/**
 * Regras de reciclagem da região 2 (M4.06.d): o pó, os patamares e o retorno da versão `.1`, com o catálogo `.8`. Os
 * acessórios novos são do patamar 3 (pó multiplicado por 6).
 */
export const regionTwoRecyclingRules = freezeFixture<RecyclingRules>({
  ...recyclingRules,
  version: "recycling-0.1.0-experimental.2",
  inventoryVersion: regionTwoInventoryContent.version,
});
