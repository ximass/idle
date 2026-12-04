import { marketRules } from "@medieval-rpg/game-content";
import { validateMarketRules } from "@medieval-rpg/game-engine";
import type { MarketRules } from "@medieval-rpg/game-types";

/**
 * Regras do mercado publicadas, da mais antiga à vigente. Cada anúncio guarda a versão com que nasceu (`rules_version`) e é
 * sempre tratado por ela: ao publicar regras novas, acrescente-as ao fim da lista e ajuste a vigente. Cada entrada passa
 * por `validateMarketRules` quando o módulo é carregado, no boot; regras inválidas impedem a API de subir.
 */
export function loadMarketRules(catalogs: readonly MarketRules[]): readonly MarketRules[] {
  const versions = new Set<string>();
  for (const rules of catalogs) {
    validateMarketRules(rules);
    if (versions.has(rules.version)) throw new Error(`Versão duplicada das regras do mercado: ${rules.version}.`);
    versions.add(rules.version);
  }
  if (catalogs.length === 0) throw new Error("Nenhuma regra do mercado registrada.");
  return catalogs;
}

export const marketRulesCatalogs: readonly MarketRules[] = loadMarketRules([marketRules]);

/** Regras que valem para os anúncios novos: a última versão registrada. */
export const currentMarketRules: MarketRules = marketRulesCatalogs.at(-1) ?? marketRules;

/** Regras de uma versão gravada em um anúncio, ou `undefined` quando esta versão do servidor não a conhece. */
export function marketRulesFor(version: string): MarketRules | undefined {
  return marketRulesCatalogs.find((rules) => rules.version === version);
}
