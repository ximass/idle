<script setup lang="ts">
import PixelIcon from "./PixelIcon.vue";

const props = defineProps<{ slotNumber: number }>();
const emit = defineEmits<{ recruit: [slot: number] }>();
</script>

<template>
  <button
    type="button"
    class="empty flex w-full items-center gap-3 p-3 text-left text-ash hover:text-bone"
    @click="emit('recruit', props.slotNumber)"
  >
    <span class="grid size-12 shrink-0 place-items-center border border-dashed border-iron-strong">
      <PixelIcon name="plus" />
    </span>
    <span class="min-w-0">
      <span class="block font-bold text-bone">Recrutar personagem</span>
      <span class="block text-sm">Vaga {{ props.slotNumber }} livre</span>
    </span>
  </button>
</template>

<style scoped>
.empty {
  border: 1px dashed var(--color-iron-strong);
  min-height: 4.5rem;
}

.empty:hover {
  border-color: var(--color-gold);
}
</style>
