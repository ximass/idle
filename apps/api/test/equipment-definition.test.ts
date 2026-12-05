import {
  currentInventoryContent, enhancementRules, enhancementRulesCatalogs, gearInventoryContent, regionTwoEnhancementRules,
} from "@medieval-rpg/game-content";
import { enhancementBonusBps } from "@medieval-rpg/game-engine";
import { ENHANCEMENT_MAX_LEVEL } from "@medieval-rpg/game-types";
import { expect, test } from "vitest";
import { instanceModifiers } from "../src/economy/equipment-definition.js";

const rulesVersion = enhancementRules.version;
const stat = (modifiers: ReturnType<typeof instanceModifiers>, name: string) => {
  const found = modifiers?.find((modifier) => modifier.stat === name);
  return found?.kind === "flat" ? found.amount : undefined;
};

test("o aprimoramento soma 400 BPS por nível ao bônus de raridade, com o arredondamento do catálogo da instância", () => {
  expect(enhancementBonusBps(enhancementRules, ENHANCEMENT_MAX_LEVEL)).toBe(4_000);
  const axe = { definitionId: "iron-axe", rarity: "rare" as const };

  // Catálogo atual (arredondamento ao inteiro mais próximo): ataque 4 e crítico 300 com +70% (30% de raridade + 40%).
  const nearest = (enhancementLevel: number) => instanceModifiers({ ...axe, definitionVersion: currentInventoryContent.version, enhancementLevel, enhancementRulesVersion: enhancementLevel === 0 ? null : rulesVersion });
  expect(stat(nearest(0), "physicalAttack")).toBe(5);
  expect(stat(nearest(10), "physicalAttack")).toBe(7);
  expect(stat(nearest(10), "criticalChanceBps")).toBe(510);

  // Catálogo antigo (trunca): a mesma instância continua aprimorável, com ataque 3 e crítico 100.
  const truncated = (enhancementLevel: number) => instanceModifiers({ ...axe, definitionVersion: gearInventoryContent.version, enhancementLevel, enhancementRulesVersion: enhancementLevel === 0 ? null : rulesVersion });
  expect(stat(truncated(0), "physicalAttack")).toBe(3);
  expect(stat(truncated(10), "physicalAttack")).toBe(5);
  expect(stat(truncated(10), "criticalChanceBps")).toBe(170);
});

test("a omissão do nível equivale a +0 e o aprimoramento não arredonda duas vezes", () => {
  const sword = { definitionId: "training-sword", definitionVersion: currentInventoryContent.version, rarity: "common" as const };
  expect(instanceModifiers(sword)).toEqual(instanceModifiers({ ...sword, enhancementLevel: 0 }));
  // O bônus de 3 × 16% = 0,48 ainda arredonda para 0 em +4; 3 × 20% = 0,6 arredonda para 1 em +5 (um único arredondamento).
  const enhanced = (enhancementLevel: number) => instanceModifiers({ ...sword, enhancementLevel, enhancementRulesVersion: rulesVersion });
  expect(stat(enhanced(4), "physicalAttack")).toBe(3);
  expect(stat(enhanced(5), "physicalAttack")).toBe(4);
  expect(instanceModifiers({ definitionId: "removed-sword", definitionVersion: "inventory-9.9.9", rarity: "common" })).toBeUndefined();
});

test("o bônus por nível vem das regras da versão gravada na instância, não das vigentes", () => {
  // Um registro com a versão antiga (200 BPS por nível) e a atual (400): a mesma +10 vale +20% ou +40% conforme a versão gravada.
  const oldVersion = "enhancement-0.0.1-old";
  const registry = [{ version: oldVersion, bonusBpsPerLevel: 200 }, { version: rulesVersion, bonusBpsPerLevel: enhancementRules.bonusBpsPerLevel }];
  const axe = { definitionId: "iron-axe", definitionVersion: currentInventoryContent.version, rarity: "rare" as const };
  const at = (enhancementRulesVersion: string | null | undefined, enhancementLevel = 10) =>
    instanceModifiers({ ...axe, enhancementLevel, ...(enhancementRulesVersion === undefined ? {} : { enhancementRulesVersion }) }, registry);
  // Ataque 4 e crítico 300 de base, com +30% de raridade: +10 antiga soma 20% (+50%) e a atual 40% (+70%).
  expect(stat(at(oldVersion), "physicalAttack")).toBe(6);
  expect(stat(at(rulesVersion), "physicalAttack")).toBe(7);
  expect(stat(at(oldVersion), "criticalChanceBps")).toBe(450);
  expect(stat(at(rulesVersion), "criticalChanceBps")).toBe(510);
  expect(at(oldVersion)).not.toEqual(at(rulesVersion));

  // Sem nível não há versão a resolver; com nível, versão ausente ou desconhecida não consta neste servidor.
  expect(at(null, 0)).toEqual(instanceModifiers(axe, registry));
  expect(at(null)).toBeUndefined();
  expect(at(undefined)).toBeUndefined();
  expect(at("enhancement-unknown")).toBeUndefined();

  // O registro publicado termina nas regras atuais, sem versões repetidas, e é o padrão da resolução.
  expect(enhancementRulesCatalogs.at(-1)).toBe(regionTwoEnhancementRules);
  expect(new Set(enhancementRulesCatalogs.map(({ version }) => version)).size).toBe(enhancementRulesCatalogs.length);
  const current = { ...axe, enhancementLevel: 3, enhancementRulesVersion: rulesVersion };
  expect(instanceModifiers(current)).toEqual(instanceModifiers(current, enhancementRulesCatalogs));
  expect(instanceModifiers({ ...current, enhancementRulesVersion: oldVersion })).toBeUndefined();
});
