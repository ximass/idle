import {
  type CharacterProfessions, characterProfessions, type CraftingQueueEntry, craftingQuote, type CraftingQuote, type ProfessionCatalog,
  professionCatalog,
} from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { ref } from "vue";
import { request } from "../api/client";
import { useSessionStore } from "./session";

/**
 * Catálogo de profissões, progresso individual e cotações. O servidor é a autoridade sobre receitas conhecidas,
 * níveis e reservas; a interface só exibe o que ele confirmou.
 */
export const useProfessionsStore = defineStore("professions", () => {
  const session = useSessionStore();
  const catalog = ref<ProfessionCatalog | null>(null);
  const progress = ref(new Map<string, CharacterProfessions>());
  // Sequências crescentes durante toda a vida da página: `reset` só sobe o piso, e respostas pedidas antes dele
  // (sessão anterior) nunca são aplicadas.
  let catalogSequence = 0;
  let catalogApplied = 0;
  let progressSequence = 0;
  let progressFloor = 0;
  const progressApplied = new Map<string, number>();

  /** Recarrega sempre: o conhecimento de receitas da conta muda quando um personagem sobe de nível. */
  async function loadCatalog(): Promise<void> {
    const sequence = ++catalogSequence;
    const loaded = await request("/professions", professionCatalog, { token: session.token });
    if (sequence <= catalogApplied) return;
    catalogApplied = sequence;
    catalog.value = loaded;
  }

  async function loadProgress(characterId: string): Promise<void> {
    const sequence = ++progressSequence;
    const loaded = await request(`/characters/${characterId}/professions`, characterProfessions, { token: session.token });
    if (sequence <= Math.max(progressFloor, progressApplied.get(characterId) ?? 0)) return;
    progressApplied.set(characterId, sequence);
    progress.value = new Map(progress.value).set(characterId, loaded);
  }

  /** Reserva e disponibilidade de uma fila, sem reservar nada. */
  function quote(characterId: string, queue: readonly CraftingQueueEntry[], signal?: AbortSignal): Promise<CraftingQuote> {
    return request("/professions/crafting/quote", craftingQuote, {
      method: "POST", body: { characterId, queue }, token: session.token, ...(signal === undefined ? {} : { signal }),
    });
  }

  function reset(): void {
    catalog.value = null;
    progress.value = new Map();
    catalogApplied = catalogSequence;
    progressFloor = progressSequence;
    progressApplied.clear();
  }

  return { catalog, progress, loadCatalog, loadProgress, quote, reset };
});
