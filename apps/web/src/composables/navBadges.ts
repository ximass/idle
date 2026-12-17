import { computed } from "vue";
import { plural } from "../badges";
import type { NavItem } from "../navigation";
import { useBadgesStore } from "../stores/badges";
import { useMarketStore } from "../stores/market";

export interface NavBadge {
  readonly count: number;
  /** Complemento do número para leitores de tela. */
  readonly label: string;
}

/** Avisos numéricos de cada seção da dock (e do menu "Mais"); seções sem aviso ficam de fora. */
export function useNavBadges() {
  const market = useMarketStore();
  const badges = useBadgesStore();
  return computed(() => {
    const result: Partial<Record<NavItem["name"], NavBadge>> = {};
    if (market.expiredCount > 0) result.market = { count: market.expiredCount, label: " anúncios expirados aguardando recolhimento" };
    if (badges.heroes > 0) {
      result.team = {
        count: badges.heroes,
        label: ` ${plural(badges.heroes, "herói com pontos para distribuir", "heróis com pontos para distribuir")}`,
      };
    }
    if (badges.arena > 0) {
      result.arena = { count: badges.arena, label: " tentativas ranqueadas acumuladas no máximo; use antes de perder a regeneração" };
    }
    if (badges.professions > 0) {
      result.professions = {
        count: badges.professions,
        label: ` ${plural(badges.professions, "herói com coleta ou fabricação encerrada", "heróis com coleta ou fabricação encerrada")}`,
      };
    }
    return result;
  });
}
