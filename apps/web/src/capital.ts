import { equipmentRarity, type EquipmentRarity, type RecyclingPreview, type RecyclingRuleCriteria } from "@medieval-rpg/contracts";
import { rarityPresentation, slotPresentation } from "./content/labels";

/** Raridades da mais comum à mais rara, na ordem dos contratos. */
export const rarityOrder: readonly EquipmentRarity[] = equipmentRarity.options;

export function rarityRank(rarity: EquipmentRarity): number {
  return rarityOrder.indexOf(rarity);
}

/** Texto para busca por nome: sem acentos, caixa ou espaços nas pontas. */
export function searchable(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();
}

/** Contagem por raridade, da mais comum à mais rara, só com as presentes: "3 Comum, 1 Raro". */
export function rarityCounts(rarities: readonly EquipmentRarity[]): { rarity: EquipmentRarity; count: number }[] {
  const counts = new Map<EquipmentRarity, number>();
  for (const rarity of rarities) counts.set(rarity, (counts.get(rarity) ?? 0) + 1);
  return rarityOrder.flatMap((rarity) => {
    const count = counts.get(rarity);
    return count === undefined ? [] : [{ rarity, count }];
  });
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
