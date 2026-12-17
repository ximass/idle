import { characterSkillProgress, type RankedArenaOverview, rankedArenaOverview } from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { request } from "../api/client";
import { arenaAttemptsAtMax, finishedProfessions, heroesWithPoints } from "../badges";
import { useActivitiesStore } from "./activities";
import { useRosterStore } from "./roster";
import { useSessionStore } from "./session";

/**
 * Avisos numéricos da dock. Pontos de atributo vêm do elenco e a atividade encerrada, das atividades já carregadas; só os
 * pontos de habilidade e as tentativas da arena exigem consulta, feita de forma barata (uma leitura por herói a cada
 * nível novo e uma da arena por sincronização) e sem quebrar a interface se a API não responder.
 */
export const useBadgesStore = defineStore("badges", () => {
  const session = useSessionStore();
  const roster = useRosterStore();
  const activities = useActivitiesStore();
  const skillPoints = ref(new Map<string, number>());
  const ranked = ref<RankedArenaOverview | null>(null);
  /** Chave `id:nível` da última leitura de habilidades de cada herói. */
  const skillKeys = new Map<string, string>();
  let generation = 0;

  const heroes = computed(() => heroesWithPoints(roster.characters ?? [], skillPoints.value));
  const arena = computed(() => arenaAttemptsAtMax(ranked.value));
  const professions = computed(() => finishedProfessions(roster.characters ?? [], activities.byCharacter));

  /** A tela de habilidades informa o saldo que acabou de ler ou alterar. */
  function setSkillPoints(characterId: string, points: number): void {
    const next = new Map(skillPoints.value);
    next.set(characterId, points);
    skillPoints.value = next;
    const level = roster.find(characterId)?.level;
    if (level !== undefined) skillKeys.set(characterId, `${characterId}:${level}`);
  }

  async function refreshSkills(): Promise<void> {
    const mine = generation;
    for (const character of roster.characters ?? []) {
      const key = `${character.id}:${character.level}`;
      if (skillKeys.get(character.id) === key) continue;
      try {
        const progress = await request(`/characters/${character.id}/skills`, characterSkillProgress, { token: session.token });
        if (mine !== generation) return;
        setSkillPoints(character.id, progress.availablePoints);
        skillKeys.set(character.id, key);
      } catch {
        // O aviso de pontos de habilidade fica de fora até a próxima consulta; o de atributos não depende disto.
      }
    }
  }

  async function refreshArena(): Promise<void> {
    const mine = generation;
    try {
      const overview = await request("/arena/ranked", rankedArenaOverview, { token: session.token });
      if (mine === generation) ranked.value = overview;
    } catch {
      if (mine === generation) ranked.value = null;
    }
  }

  async function refresh(): Promise<void> {
    await Promise.all([refreshSkills(), refreshArena()]);
  }

  /** A tela da arena entrega a leitura que já fez, sem nova consulta. */
  function setRanked(overview: RankedArenaOverview | null): void {
    ranked.value = overview;
  }

  function reset(): void {
    generation += 1;
    skillPoints.value = new Map();
    skillKeys.clear();
    ranked.value = null;
  }

  return { heroes, arena, professions, setSkillPoints, setRanked, refresh, reset };
});
