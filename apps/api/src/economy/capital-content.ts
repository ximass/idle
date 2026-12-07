import {
  currentInventoryContent, currentNpcCatalog, regionTwoEnhancementRules, regionTwoProfessionsContent, regionTwoRecyclingRules,
} from "@medieval-rpg/game-content";
import { validateEnhancementRules, validateNpcCatalog, validateRecyclingRules } from "@medieval-rpg/game-engine";
import type {
  EnhancementItemCatalog, EnhancementRules, NpcCatalog, ProfessionContent, RecyclingRules,
} from "@medieval-rpg/game-types";
import type { ActivityRunner } from "../activities/activity-runner.js";

export interface CapitalContent {
  readonly inventory: EnhancementItemCatalog;
  readonly enhancement: EnhancementRules;
  readonly recycling: RecyclingRules;
  readonly npc: NpcCatalog;
  readonly professions: ProfessionContent;
}

/**
 * Valida o conteúdo do Ferreiro e dos NPCs da Capital (M4.02) e confere as premissas da API: as regras e o catálogo usam
 * o catálogo de inventário das novas concessões (`applyAssetChanges`) e o vendedor de receitas vende receitas do conteúdo de
 * profissões declarado. Roda quando o módulo é carregado, no boot: conteúdo inválido impede a API de subir.
 */
export function loadCapitalContent(content: CapitalContent): CapitalContent {
  const { inventory, enhancement, recycling, npc, professions } = content;
  validateEnhancementRules(enhancement, inventory);
  validateRecyclingRules(recycling, inventory, enhancement);
  validateNpcCatalog(npc, inventory, professions, enhancement);
  if (npc.merchant.sells.length !== 0) throw new RangeError("O Mercador da Capital não vende itens.");
  if (inventory.version !== currentInventoryContent.version) {
    throw new Error("As regras do Ferreiro e dos NPCs não usam o catálogo de inventário das novas concessões.");
  }
  return content;
}

/**
 * D-315: o pó de aprimoramento só nasce da reciclagem. Confere os executores registrados na API: nenhum drop de
 * expedição ou dungeon, rendimento ou drop adicional de coleta, nem produto de receita pode ser o pó. Roda no boot
 * (`createApp`): conteúdo que o produz impede a API de subir.
 */
export function validateDustSources(dustItemId: string, runners: readonly ActivityRunner[]): void {
  const refuse = (runner: ActivityRunner, source: string): never => {
    throw new Error(`O executor ${runner.id} produz o pó de aprimoramento (${source}); o pó só nasce da reciclagem.`);
  };
  for (const runner of runners) {
    for (const [index, encounter] of (runner.encounters ?? []).entries()) {
      if (encounter.drops.some(({ itemId }) => itemId === dustItemId)) refuse(runner, `drop do encontro ${index + 1}`);
    }
    if (runner.mode !== "profession") continue;
    for (const node of runner.content.gatheringNodes) {
      if (node.yield.itemId === dustItemId) refuse(runner, `rendimento do nó ${node.id}`);
      if (node.bonusDrop?.itemId === dustItemId) refuse(runner, `drop adicional do nó ${node.id}`);
    }
    for (const { id, product } of runner.content.recipes) {
      if (product.kind === "stack" && product.itemId === dustItemId) refuse(runner, `produto da receita ${id}`);
    }
  }
}

export const capitalContent = loadCapitalContent({
  inventory: currentInventoryContent,
  enhancement: regionTwoEnhancementRules,
  recycling: regionTwoRecyclingRules,
  npc: currentNpcCatalog,
  professions: regionTwoProfessionsContent,
});
