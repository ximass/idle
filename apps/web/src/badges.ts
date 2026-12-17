import type { Activity, Character, RankedArenaOverview } from "@medieval-rpg/contracts";
import { isProfessionActivity } from "./activity";

/** Heróis com pontos de atributo ou de habilidade para gastar. `skillPoints` traz só os personagens já consultados. */
export function heroesWithPoints(
  characters: readonly Pick<Character, "id" | "attributes">[], skillPoints: ReadonlyMap<string, number>,
): number {
  return characters.filter(({ id, attributes }) => attributes.availablePoints > 0 || (skillPoints.get(id) ?? 0) > 0).length;
}

/**
 * Tentativas ranqueadas paradas no máximo (a regeneração é desperdiçada). Zero quando ainda há espera, quando há partida
 * em processamento ou quando a leitura não está disponível.
 */
export function arenaAttemptsAtMax(overview: Pick<RankedArenaOverview, "remainingAttempts" | "maxAttempts" | "pendingMatchId"> | null): number {
  if (overview === null || overview.pendingMatchId !== null) return 0;
  return overview.remainingAttempts >= overview.maxAttempts ? overview.remainingAttempts : 0;
}

/** Heróis cuja última atividade conhecida é uma coleta ou fabricação já encerrada. */
export function finishedProfessions(
  characters: readonly Pick<Character, "id">[], byCharacter: ReadonlyMap<string, Activity>,
): number {
  return characters.filter(({ id }) => {
    const activity = byCharacter.get(id);
    return activity !== undefined && activity.finishedAt !== null && isProfessionActivity(activity);
  }).length;
}

export function plural(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
}
