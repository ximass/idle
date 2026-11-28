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

  return { recruitOpen, recruitSlot, openRecruit, renewOpen };
});
