import { equipmentRarity, type EquipmentRarity, type RecyclingPreview, type RecyclingRuleCriteria } from "@medieval-rpg/contracts";
import { rarityPresentation, slotPresentation } from "./content/labels";

/** Raridades da mais comum à mais rara, na ordem dos contratos. */
export const rarityOrder: readonly EquipmentRarity[] = equipmentRarity.options;

export function rarityRank(rarity: EquipmentRarity): number {
  return rarityOrder.indexOf(rarity);
}

export const ineligibleReasons: Readonly<Record<RecyclingPreview["ineligible"][number]["reason"], string>> = {
  "not-found": "Não está mais na conta.",
  equipped: "Está equipado.",
  unavailable: "Indisponível nesta versão do jogo.",
};

/** Resumo de uma regra de reciclagem em uma frase: "Até Incomum, nível mínimo até 5, qualquer espaço, sem aprimorados." */
export function ruleSummary(rule: RecyclingRuleCriteria): string {
  const rarity = `Até ${rarityPresentation[rule.maxRarity].name}`;
  const slot = rule.slot === undefined ? "qualquer espaço" : slotPresentation[rule.slot].name.toLowerCase();
  const enhanced = rule.includeEnhanced ? "inclui aprimorados" : "sem aprimorados";
  return `${rarity}, nível mínimo até ${rule.maxMinimumLevel}, ${slot}, ${enhanced}.`;
}
