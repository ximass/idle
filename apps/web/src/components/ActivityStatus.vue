<script setup lang="ts">
import { computed } from "vue";
import { activityEndLabels, activityPlace, runningLabel } from "../activity";
import { paceText } from "../pace";
import { useActivitiesStore } from "../stores/activities";

const props = defineProps<{ characterId: string }>();
const activities = useActivitiesStore();

const current = computed(() => activities.byCharacter.get(props.characterId) ?? null);
</script>

<template>
  <div class="text-sm">
    <template v-if="current && current.finishedAt === null">
      <p class="flex flex-wrap justify-between gap-x-3">
        <span class="font-bold text-parchment">{{ activityPlace(current) }}</span>
        <span class="text-ash"><span>{{ runningLabel(current) }}</span><span v-if="current.pace">&#32;· {{ paceText[current.pace].name }}</span></span>
      </p>
    </template>
    <p v-else-if="current" class="text-ash">
      {{ current.endReason === null ? "Atividade encerrada" : activityEndLabels[current.endReason] }}.
      <span class="font-bold text-bone">Reinicie quando quiser.</span>
    </p>
    <p v-else class="text-ash">Sem atividade.</p>
  </div>
</template>
