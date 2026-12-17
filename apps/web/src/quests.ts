import type { QuestClaimResult } from "@medieval-rpg/contracts";
import { itemPresentation } from "./content/labels";
import { formatDecimal } from "./format";

/** Aviso curto da recompensa confirmada pelo servidor: ouro e pilhas recebidos. */
export function questRewardMessage(result: QuestClaimResult): string {
  const parts = [
    ...(result.reward.gold === "0" ? [] : [`${formatDecimal(result.reward.gold)} de ouro`]),
    ...result.reward.stacks.map(({ itemId, quantity }) => `${formatDecimal(quantity)} × ${itemPresentation(itemId).name}`),
  ];
  return `Recompensa recebida: ${parts.join(", ")}.`;
}
