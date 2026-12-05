import type { DungeonDefinition, LocationDefinition } from "@medieval-rpg/game-types";
import { fangDenClassGear } from "./class-gear.js";
import { regionTwoEnhancementRules, regionTwoRecyclingRules } from "./enhancement.js";
import { currentInventoryContent } from "./experimental-inventory.js";
import { greenFieldsGear } from "./mvp-gear.js";
import { regionTwoNpcCatalog } from "./npc.js";
import { regionTwoProfessionsContent } from "./professions.js";
import { questCatalog } from "./quests.js";
import { worldCatalog } from "./world-catalog.js";
import { worldContent } from "./world-monsters.js";
import { eldoriaLocations } from "./world-regions.js";

/**
 * Definições vigentes do MVP: as que a API de produção registra e serve nas novas atividades. É a fonte única do
 * `apps/api` (localidades, inventário, profissões, NPCs, Ferreiro) e do teste de escopo `test/mvp-scope.test.ts`, que não
 * pode importar `apps/api` sem atravessar a fronteira do monólito. Versões anteriores seguem exportadas à parte, só para
 * liquidar e reproduzir o que já foi gravado.
 */
export const currentContent = Object.freeze({
  /** Localidades iniciadas pelos últimos executores: Campos Verdes e o Covil (conteúdo `classGear`) e as quatro do Bosque. */
  locations: Object.freeze<readonly (LocationDefinition | DungeonDefinition)[]>([greenFieldsGear, fangDenClassGear, ...eldoriaLocations]),
  world: worldCatalog,
  combat: worldContent,
  inventory: currentInventoryContent,
  professions: regionTwoProfessionsContent,
  npc: regionTwoNpcCatalog,
  enhancement: regionTwoEnhancementRules,
  recycling: regionTwoRecyclingRules,
  quests: questCatalog,
});
