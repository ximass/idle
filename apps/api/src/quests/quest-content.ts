import { questCatalog, questTexts, type QuestText } from "@medieval-rpg/game-content";
import { validateQuestCatalog } from "@medieval-rpg/game-engine";
import type { EnhancementItemCatalog, EnhancementRules, QuestCatalog } from "@medieval-rpg/game-types";
import { capitalContent } from "../economy/capital-content.js";

export interface QuestContent {
  readonly catalog: QuestCatalog;
  readonly texts: Readonly<Record<string, QuestText>>;
}

/**
 * Valida o catálogo de missões contra o inventário e as regras de aprimoramento vigentes e confere que cada missão tem
 * título e descrição (e que nenhum texto sobra). `validateQuestCatalog` recusa equipamento, item inexistente e o Pó de
 * aprimoramento (`dustItemId`): nenhuma missão concede pó (D-315, D-332). Lança `Error`; roda quando o módulo é carregado,
 * no boot, e conteúdo inválido impede a API de subir.
 */
export function loadQuestContent(
  content: QuestContent,
  inventory: EnhancementItemCatalog,
  enhancement: Pick<EnhancementRules, "dustItemId" | "inventoryVersion">,
): QuestContent {
  validateQuestCatalog(content.catalog, inventory, enhancement);
  const ids = new Set(content.catalog.quests.map(({ id }) => id));
  for (const id of ids) {
    const text = Object.hasOwn(content.texts, id) ? content.texts[id] : undefined;
    if (text === undefined || text.title.trim() === "" || text.description.trim() === "") {
      throw new Error(`A missão ${id} não tem título e descrição.`);
    }
  }
  for (const id of Object.keys(content.texts)) {
    if (!ids.has(id)) throw new Error(`Texto de missão sem missão no catálogo: ${id}.`);
  }
  return content;
}

export const questContent = loadQuestContent(
  { catalog: questCatalog, texts: questTexts }, capitalContent.inventory, capitalContent.enhancement,
);
