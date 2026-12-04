import { enhancementRulesCatalogs, experimentalInventoryCatalogs } from "@medieval-rpg/game-content";
import { enhancementBonusBps, equipmentModifiers } from "@medieval-rpg/game-engine";
import type { EnhancementRules, EquipmentRarity, StatModifier } from "@medieval-rpg/game-types";

/** Regras de aprimoramento publicadas, por versão; injetável para provar a resolução por versão em testes. */
type EnhancementRulesRegistry = readonly Pick<EnhancementRules, "version" | "bonusBpsPerLevel">[];

interface InstanceRef {
  definitionId: string;
  definitionVersion: string;
}

export function equipmentDefinition({ definitionId, definitionVersion }: InstanceRef) {
  const catalog = experimentalInventoryCatalogs.find(({ version }) => version === definitionVersion);
  return catalog?.equipment.find(({ id }) => id === definitionId);
}

/**
 * Atributos da instância: modificadores da definição versionada ampliados de uma só vez pela raridade (D-297) e pelo
 * aprimoramento (D-314), com o arredondamento do catálogo da instância. Instâncias de catálogos antigos, que truncam,
 * continuam aprimoráveis e seguem truncando (hipótese experimental da M4.02). `enhancementLevel` sobrescreve o nível da
 * instância para cotar o nível seguinte.
 *
 * O bônus por nível vem das regras da versão gravada na instância (`enhancementRulesVersion`), não das vigentes: regras
 * novas nunca reinterpretam atributos de itens já aprimorados. Devolve `undefined` quando a definição, a versão do
 * catálogo ou a versão das regras (ausente com nível acima de zero, ou desconhecida) não constam nesta versão do servidor.
 */
export function instanceModifiers(
  row: InstanceRef & { rarity: EquipmentRarity; enhancementLevel?: number; enhancementRulesVersion?: string | null | undefined },
  registry: EnhancementRulesRegistry = enhancementRulesCatalogs,
): StatModifier[] | undefined {
  const catalog = experimentalInventoryCatalogs.find(({ version }) => version === row.definitionVersion);
  const definition = catalog?.equipment.find(({ id }) => id === row.definitionId);
  if (catalog === undefined || definition === undefined) return undefined;
  const level = row.enhancementLevel ?? 0;
  let enhancement = 0;
  if (level > 0) {
    const rules = registry.find(({ version }) => version === row.enhancementRulesVersion);
    if (rules === undefined) return undefined;
    enhancement = enhancementBonusBps(rules, level);
  }
  return equipmentModifiers(definition.modifiers ?? [], row.rarity, catalog.rarityBonusBps, catalog.rarityRounding, enhancement);
}
