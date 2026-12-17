import { defineStore } from "pinia";
import { ref } from "vue";

/** Estado de interface compartilhado entre o shell e as telas. */
export const useUiStore = defineStore("ui", () => {
  const recruitOpen = ref(false);
  const recruitSlot = ref<number | null>(null);

  function openRecruit(slot: number | null = null): void {
    recruitSlot.value = slot;
    recruitOpen.value = true;
  }

  const renewOpen = ref(false);
  /** Diário de missões aberto pelo HUD. */
  const questsOpen = ref(false);
  /** Pedido de abrir os drops recentes vindo de outro componente (ex.: relatório de retorno); o shell reage ao contador. */
  const dropsRequest = ref(0);

  function requestDrops(): void {
    dropsRequest.value += 1;
  }

  return { recruitOpen, recruitSlot, openRecruit, renewOpen, questsOpen, dropsRequest, requestDrops };
});
