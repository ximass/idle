import type { Character, QuestClaimResult } from "@medieval-rpg/contracts";
import type { RouteLocationRaw } from "vue-router";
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

export interface QuestTarget {
  readonly label: string;
  readonly to: RouteLocationRaw;
}

type Hero = Pick<Character, "id" | "attributes">;

const heroes: QuestTarget = { label: "Ir para Heróis", to: { name: "team" } };
const world: QuestTarget = { label: "Ir para o Mundo", to: { name: "expeditions" } };

function heroTab(hero: Hero | undefined, tab: "atributos" | "habilidades", label: string): QuestTarget {
  return hero === undefined ? heroes : { label, to: { name: "character", params: { id: hero.id }, query: { aba: tab } } };
}

/** Tela em que cada missão da cadeia é cumprida (IDs estáveis do catálogo). */
const targets = {
  "recruit-first-hero": () => heroes,
  "first-expedition": () => world,
  "spend-attribute-points": (roster: readonly Hero[]) => heroTab(
    roster.find(({ attributes }) => attributes.availablePoints > 0) ?? roster[0], "atributos", "Ir para Atributos"),
  "learn-first-skill": (roster: readonly Hero[]) => heroTab(roster[0], "habilidades", "Ir para Habilidades"),
  "first-craft": () => ({ label: "Ir para Fabricação", to: { name: "professions", query: { aba: "fabricacao" } } }),
  "merchant-visit": () => ({ label: "Ir para o Mercador", to: { name: "capital", query: { npc: "mercador" } } }),
  "first-market-listing": () => ({ label: "Ir para o Mercado", to: { name: "market", query: { aba: "vender" } } }),
  "clear-fang-den": () => world,
  "arena-training": () => ({ label: "Ir para a Arena", to: { name: "arena" } }),
  "enter-eldoria": () => world,
} satisfies Readonly<Record<string, (roster: readonly Hero[]) => QuestTarget>>;

function isMapped(questId: string): questId is keyof typeof targets {
  return Object.hasOwn(targets, questId);
}

/** Destino da missão; `null` para um ID que a interface ainda não conhece. */
export function questTarget(questId: string, roster: readonly Hero[]): QuestTarget | null {
  return isMapped(questId) ? targets[questId](roster) : null;
}
