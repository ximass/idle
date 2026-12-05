import type { Quest, QuestClaimResult, QuestList } from "@medieval-rpg/contracts";
import { defineStore } from "pinia";
import { computed, ref } from "vue";
import { claimQuest, fetchQuests } from "../api/quests";
import { useInventoryStore } from "./inventory";
import { useSessionStore } from "./session";

/**
 * Missões introdutórias (M4.06.e3, D-332 e D-336). O servidor avalia o progresso e a elegibilidade sobre o estado liquidado
 * da conta e registra a recompensa única: a interface só mostra o que ele devolve e confirma cada reivindicação com a
 * chave idempotente da tentativa (a tela que chama escolhe a chave e a reutiliza ao repetir a mesma ação).
 */
export const useQuestsStore = defineStore("quests", () => {
  const session = useSessionStore();
  const list = ref<QuestList | null>(null);
  let sequence = 0;
  let applied = 0;

  const quests = computed<readonly Quest[]>(() => list.value?.quests ?? []);
  const total = computed(() => quests.value.length);
  const claimedCount = computed(() => quests.value.filter(({ state }) => state === "claimed").length);
  /** Primeira missão não reivindicada (`active` ou `claimable`); nula quando a cadeia terminou ou ainda não carregou. */
  const current = computed(() => quests.value.find(({ state }) => state !== "claimed") ?? null);
  const finished = computed(() => list.value !== null && total.value > 0 && current.value === null);

  /** Lê a cadeia; respostas fora de ordem não sobrescrevem uma leitura mais nova. */
  async function load(): Promise<void> {
    const mine = ++sequence;
    const loaded = await fetchQuests(session.token);
    if (mine <= applied) return;
    applied = mine;
    list.value = loaded;
  }

  /**
   * Reivindica a missão. O saldo da resposta vale já; o inventário e a cadeia relidos confirmam o que o servidor liquidou.
   * Falhas de leitura depois da confirmação não desfazem a operação: a tela se corrige na próxima leitura.
   */
  async function claim(questId: string, idempotencyKey: string): Promise<QuestClaimResult> {
    const result = await claimQuest(session.token, questId, idempotencyKey);
    const inventory = useInventoryStore();
    if (inventory.inventory !== null) {
      inventory.inventory = { ...inventory.inventory, gold: (BigInt(inventory.inventory.gold) + BigInt(result.reward.gold)).toString() };
    }
    await Promise.allSettled([inventory.load(), load()]);
    return result;
  }

  function reset(): void {
    list.value = null;
    applied = sequence;
  }

  return { list, quests, total, claimedCount, current, finished, load, claim, reset };
});
