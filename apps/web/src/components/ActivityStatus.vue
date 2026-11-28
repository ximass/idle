<script setup lang="ts">
import { computed } from "vue";
import { activityProgress } from "../activity";
import { useNow } from "../composables/now";
import { locationName } from "../content/labels";
import { formatDuration } from "../format";
import { useActivitiesStore } from "../stores/activities";

const props = defineProps<{ characterId: string }>();
const activities = useActivitiesStore();
const now = useNow();

const current = computed(() => activities.byCharacter.get(props.characterId) ?? null);
const progress = computed(() => (current.value === null ? null : activityProgress(current.value, now.value)));
</script>

<template>
  <div class="text-sm">
    <template v-if="current && progress && progress.phase !== 'finished'">
      <p class="flex flex-wrap justify-between gap-x-3">
        <span class="font-bold text-parchment">{{ locationName(current.locationId) }}</span>
        <span v-if="progress.phase === 'running'" class="text-ash">termina em {{ formatDuration(progress.remainingMs) }}</span>
        <span v-else class="text-ash">período concluído</span>
      </p>
      <div class="track mt-1" aria-hidden="true"><div class="fill" :style="{ width: `${progress.ratio * 100}%` }" /></div>
    </template>
    <p v-else-if="current" class="text-ash">
      Atividade encerrada, {{ current.result.victories }} vitórias. <span class="font-bold text-bone">Reinicie quando quiser.</span>
    </p>
    <p v-else class="text-ash">Sem atividade.</p>
  </div>
</template>

<style scoped>
.track {
  height: 4px;
  background: var(--color-ink);
}

.fill {
  height: 100%;
  background: var(--color-gold);
}
</style>
