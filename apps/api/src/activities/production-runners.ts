import type { ActivityRunner } from "./activity-runner.js";
import {
  classGearCraftingRunner, classGearGatheringRunner, craftingRunner, gatheringRunner, npcCraftingRunner, npcGatheringRunner,
  regionTwoCraftingRunner, regionTwoGatheringRunner,
} from "./profession-runner.js";
import {
  autoPotionDungeonRunner, autoPotionExpeditionRunners, continuousExpeditionRunners, eldoriaOutskirtsRunner, fangDenClassGearRunner, fangDenEntryRunner, fangDenGearRunner, fangDenNormalRunner, fangDenRecoveryRunner,
  fangDenRunResetRunner, fangDenRunner, greenFieldsClassGearRunner, greenFieldsExpeditionRunner, greenFieldsGearRunner,
  greenFieldsMvpAlphaRunner, greenFieldsMvpCombatRunner, greenFieldsPartyRunner, greenFieldsRunner, greenFieldsSkillExpeditionRunner,
  greenFieldsSoloReferenceRunner, greenFieldsSoloRunner, greenFieldsWaveRunner, hollowOakClearingRunner, mistHollowRunner, whisperingThicketRunner,
  historicalPacedRunners, fangDenRoomsRunner, pacedExpeditionRunners, pacedHollowOakClearingRunner,
} from "./pve-runner.js";

/**
 * Executores registrados pela API de produção. A ordem importa: o último executor não aposentado de cada localidade (e de
 * cada profissão) inicia as novas atividades, e os anteriores seguem registrados só para liquidar e reproduzir.
 */
export const productionRunners: readonly ActivityRunner[] = Object.freeze([
  greenFieldsRunner, greenFieldsExpeditionRunner, greenFieldsSkillExpeditionRunner, greenFieldsSoloReferenceRunner,
  greenFieldsMvpCombatRunner, greenFieldsMvpAlphaRunner, greenFieldsPartyRunner, fangDenRunner, greenFieldsGearRunner,
  fangDenGearRunner, greenFieldsSoloRunner, fangDenNormalRunner, fangDenRecoveryRunner, fangDenRunResetRunner, fangDenEntryRunner,
  // M4.06: equipamentos de classe; o último executor de cada localidade inicia as novas atividades.
  greenFieldsClassGearRunner, fangDenClassGearRunner,
  // Coleta e fabricação: o último executor de cada tipo inicia as novas atividades.
  gatheringRunner, craftingRunner, classGearGatheringRunner, classGearCraftingRunner,
  // M4.02: receitas de NPC; as versões anteriores seguem registradas só para liquidar e reproduzir.
  npcGatheringRunner, npcCraftingRunner,
  // M4.06.d: nós e receitas da região 2.
  regionTwoGatheringRunner, regionTwoCraftingRunner,
  // M4.06.c: expedições solo do Bosque de Eldoria, uma por localidade.
  eldoriaOutskirtsRunner, whisperingThicketRunner, mistHollowRunner, hollowOakClearingRunner,
  ...continuousExpeditionRunners,
  ...autoPotionExpeditionRunners, autoPotionDungeonRunner,
  // D-346: novas expedições em Campos Verdes correm em ondas; as abertas terminam no executor de origem.
  greenFieldsWaveRunner,
  // Etapa 3e: ondas e ritmos em todas as localidades de caça, Clareira e Covil em salas, com as armas de D-347.
  ...historicalPacedRunners,
  ...pacedExpeditionRunners, pacedHollowOakClearingRunner, fangDenRoomsRunner,
]);
