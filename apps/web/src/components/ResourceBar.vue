<script setup lang="ts">
import { computed } from "vue";
import { formatInteger } from "../format";

const props = defineProps<{ label: string; value: number; max: number; tone: "hp" | "mp" }>();
const ratio = computed(() => (props.max <= 0 ? 0 : Math.min(1, Math.max(0, props.value / props.max))));
</script>

<template>
  <div class="min-w-0">
    <div class="flex items-baseline justify-between gap-2 text-sm">
      <span class="text-ash">{{ props.label }}</span>
      <span class="text-bone">{{ formatInteger(props.value) }}<span class="text-ash"> / {{ formatInteger(props.max) }}</span></span>
    </div>
    <div
      class="bar mt-1"
      role="meter"
      :aria-label="props.label"
      :aria-valuenow="props.value"
      aria-valuemin="0"
      :aria-valuemax="props.max"
    >
      <div class="fill" :class="props.tone" :style="{ width: `${ratio * 100}%` }" />
    </div>
  </div>
</template>

<style scoped>
.bar {
  height: 8px;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.fill {
  height: 100%;
  /* Divisões a cada 4 px lembram as barras dos sprites. */
  background-image: repeating-linear-gradient(90deg, transparent 0 3px, rgb(0 0 0 / 0.28) 3px 4px);
}

.hp {
  background-color: var(--color-blood);
}

.mp {
  background-color: var(--color-lapis);
}
</style>
