import {
  BPS_SCALE,
  ENHANCEMENT_MAX_LEVEL,
  type EnhancementItemCatalog,
  type EnhancementRules,
  equipmentRarities,
  equipmentSlots,
  type RecyclingCandidate,
  type RecyclingEntryQuote,
  type RecyclingQuote,
  type RecyclingRule,
  type RecyclingRules,
} from "@medieval-rpg/game-types";
import { validateEnhancementState } from "./enhancement.js";
import { equipmentTierIndex, validateEquipmentTiers } from "./equipment-tier.js";
import { bpsScale, integer, requireValue } from "./numeric.js";
import { professionIdentifier } from "./validate-profession-content.js";

const maxTierMultiplier = 1_000;
const maxBaseDust = 1_000_000;

/**
 * Valida as regras de reciclagem contra o catálogo de inventário declarado e, quando informadas, contra as regras de
 * aprimoramento que consomem o pó (mesmo catálogo, mesmo item de pó e os mesmos patamares). O pó base cresce
 * estritamente com a raridade, o multiplicador não diminui com o patamar e a fração devolvida do pó investido fica
 * abaixo de 100%, o que impede um ciclo aprimorar e reciclar com ganho de pó.
 */
export function validateRecyclingRules(
  rules: RecyclingRules,
  catalog: EnhancementItemCatalog,
  enhancementRules?: EnhancementRules,
): void {
  professionIdentifier(rules.version, "version");
  requireValue(rules.inventoryVersion === catalog.version, "inventoryVersion", "catálogo de inventário incompatível");
  requireValue(
    catalog.stackIds.includes(professionIdentifier(rules.dustItemId, "dustItemId")),
    "dustItemId",
    "item fora do catálogo de inventário",
  );
  validateEquipmentTiers(rules.tiers, "tiers");
  let previousMultiplier = 1;
  for (const [index, tier] of rules.tiers.entries()) {
    const multiplier = integer(tier.dustMultiplier, `tiers[${index}].dustMultiplier`, 1, maxTierMultiplier);
    requireValue(multiplier >= previousMultiplier, `tiers[${index}].dustMultiplier`, "o pó não pode diminuir com o patamar");
    previousMultiplier = multiplier;
  }
  requireValue(typeof rules.baseDust === "object" && rules.baseDust !== null, "baseDust", "esperado objeto");
  let previousDust = 0;
  for (const rarity of equipmentRarities) {
    const dust = integer(rules.baseDust[rarity], `baseDust.${rarity}`, 1, maxBaseDust);
    requireValue(dust > previousDust, `baseDust.${rarity}`, "o pó base precisa crescer com a raridade");
    previousDust = dust;
  }
  integer(rules.investedDustReturnBps, "investedDustReturnBps", 0, BPS_SCALE - 1);

  if (enhancementRules !== undefined) {
    requireValue(rules.inventoryVersion === enhancementRules.inventoryVersion, "inventoryVersion", "difere das regras de aprimoramento");
    requireValue(rules.dustItemId === enhancementRules.dustItemId, "dustItemId", "difere do pó das regras de aprimoramento");
    requireValue(
      rules.tiers.length === enhancementRules.tiers.length
        && rules.tiers.every((tier, index) => tier.minimumLevel === enhancementRules.tiers[index]?.minimumLevel),
      "tiers",
      "patamares diferentes dos das regras de aprimoramento",
    );
  }
}

/** Valida uma regra de reciclagem automática salva pela conta. Lança `RangeError` com o campo. */
export function validateRecyclingRule(rule: RecyclingRule): void {
  requireValue(typeof rule === "object" && rule !== null, "rule", "esperado objeto");
  requireValue(equipmentRarities.includes(rule.maxRarity), "rule.maxRarity", "raridade desconhecida");
  integer(rule.maxMinimumLevel, "rule.maxMinimumLevel", 1);
  requireValue(rule.slot === undefined || equipmentSlots.includes(rule.slot), "rule.slot", "slot desconhecido");
  requireValue(typeof rule.includeEnhanced === "boolean", "rule.includeEnhanced", "esperado booleano");
}

/** Pontos de um item como a regra e a cotação o enxergam; itens equipados nunca são reciclados. */
export type RecyclingMatchSubject = Pick<RecyclingCandidate, "slot" | "rarity" | "minimumLevel" | "enhancementLevel" | "equipped">;

/**
 * Predicado puro da regra automática (D-316): o item casa quando a raridade não excede `maxRarity`, o nível mínimo não
 * excede `maxMinimumLevel`, o slot confere (se a regra tiver slot) e, para itens aprimorados, `includeEnhanced` está
 * ligado. Item equipado nunca casa, qualquer que seja a regra.
 */
export function matchesRecyclingRule(rule: RecyclingRule, item: RecyclingMatchSubject): boolean {
  validateRecyclingRule(rule);
  requireValue(typeof item.equipped === "boolean", "item.equipped", "esperado booleano");
  requireValue(equipmentRarities.includes(item.rarity), "item.rarity", "raridade desconhecida");
  requireValue(equipmentSlots.includes(item.slot), "item.slot", "slot desconhecido");
  integer(item.minimumLevel, "item.minimumLevel", 1);
  integer(item.enhancementLevel, "item.enhancementLevel", 0, ENHANCEMENT_MAX_LEVEL);
  if (item.equipped) return false;
  if (equipmentRarities.indexOf(item.rarity) > equipmentRarities.indexOf(rule.maxRarity)) return false;
  if (item.minimumLevel > rule.maxMinimumLevel) return false;
  if (rule.slot !== undefined && item.slot !== rule.slot) return false;
  return item.enhancementLevel === 0 || rule.includeEnhanced;
}

/**
 * Cotação de reciclar um ou vários itens (D-315): pó base por raridade e patamar mais a fração do pó investido nas
 * tentativas bem-sucedidas, arredondada para baixo por item. Não devolve ouro. Recusa lista com IDs repetidos, item
 * equipado e estado de aprimoramento inválido. Uma lista vazia rende zero.
 */
export function quoteRecycling(rules: RecyclingRules, items: readonly RecyclingCandidate[]): RecyclingQuote {
  const seen = new Set<string>();
  const entries: RecyclingEntryQuote[] = [];
  let totalDust = 0n;
  for (const [index, item] of items.entries()) {
    const field = `items[${index}]`;
    requireValue(typeof item.id === "string" && item.id.length >= 1 && item.id.length <= 128, `${field}.id`, "identificador inválido");
    requireValue(!seen.has(item.id), `${field}.id`, "item repetido");
    seen.add(item.id);
    requireValue(item.equipped === false, `${field}.equipped`, "item equipado não pode ser reciclado");
    requireValue(equipmentRarities.includes(item.rarity), `${field}.rarity`, "raridade desconhecida");
    validateEnhancementState({ level: item.enhancementLevel, investedDust: item.investedDust }, field);
    const tierIndex = equipmentTierIndex(rules.tiers, item.minimumLevel);
    const tier = rules.tiers[tierIndex];
    requireValue(tier !== undefined, "rules.tiers", "patamar ausente");
    const baseDust = BigInt(rules.baseDust[item.rarity]) * BigInt(tier.dustMultiplier);
    const returnedDust = (item.investedDust * BigInt(rules.investedDustReturnBps)) / bpsScale;
    const dust = baseDust + returnedDust;
    entries.push({ id: item.id, tierIndex, baseDust, returnedDust, dust });
    totalDust += dust;
  }
  return { entries, totalDust };
}
