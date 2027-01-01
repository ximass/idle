import type { DungeonDefinition, LocationDefinition } from "@medieval-rpg/game-types";
import { regionTwoEnhancementRules, regionTwoRecyclingRules } from "./enhancement.js";
import { currentInventoryContent } from "./experimental-inventory.js";
import { currentNpcCatalog } from "./npc.js";
import { regionTwoProfessionsContent } from "./professions.js";
import { calibratedSoloLocations, fangDenRooms } from "./paced-expeditions.js";
import { questCatalog } from "./quests.js";
import { rebalancedContent, rebalancedWorldCatalog } from "./skill-balance.js";

/**
 * Definições vigentes do MVP: as que a API de produção registra e serve nas novas atividades. É a fonte única do
 * `apps/api` (localidades, inventário, profissões, NPCs, Ferreiro) e do teste de escopo `test/mvp-scope.test.ts`, que não
 * pode importar `apps/api` sem atravessar a fronteira do monólito. Versões anteriores seguem exportadas à parte, só para
 * liquidar e reproduzir o que já foi gravado.
 */
export const currentContent = Object.freeze({
  /** Localidades como os últimos executores as iniciam, no ritmo `normal`: caça em ondas, Clareira e Covil em salas. */
  locations: Object.freeze<readonly (LocationDefinition | DungeonDefinition)[]>([...calibratedSoloLocations, fangDenRooms]),
  world: rebalancedWorldCatalog,
  combat: rebalancedContent,
  inventory: currentInventoryContent,
  professions: regionTwoProfessionsContent,
  npc: currentNpcCatalog,
  enhancement: regionTwoEnhancementRules,
  recycling: regionTwoRecyclingRules,
  quests: questCatalog,
});
