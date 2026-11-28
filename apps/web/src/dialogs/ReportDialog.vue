<script setup lang="ts">
import { computed } from "vue";
import ActivityResultList from "../components/ActivityResultList.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";

/** Relatório consolidado do período em que a página ficou fechada (D-223). Não concede recompensas. */
const activities = useActivitiesStore();
const roster = useRosterStore();

const open = computed({
  get: () => activities.report !== null,
  set: (value: boolean) => {
    if (!value) activities.acknowledgeReport();
  },
});
const entries = computed(() => (activities.report?.characters ?? []).map((entry) => ({
  ...entry, character: roster.find(entry.characterId) ?? null,
})));
</script>

<template>
  <AdaptiveDialog v-model:open="open" title="Enquanto você esteve fora" description="Resultados já liquidados e entregues à sua conta.">
    <ul class="grid gap-5">
      <li v-for="entry in entries" :key="entry.characterId" class="grid gap-3">
        <div class="flex items-center gap-3">
          <ClassSigil v-if="entry.character" :class-id="entry.character.classId" />
          <div class="min-w-0">
            <p class="truncate font-display text-heading text-parchment">{{ entry.character?.name ?? "Personagem dispensado" }}</p>
            <p v-if="entry.finishedActivities > 0" class="text-sm text-ash">
              {{ entry.finishedActivities === 1 ? "1 atividade encerrada" : `${entry.finishedActivities} atividades encerradas` }}
            </p>
          </div>
        </div>
        <ActivityResultList :result="entry" />
      </li>
    </ul>
    <template #footer>
      <button type="button" class="btn btn-primary pixel-frame" @click="open = false">Continuar</button>
    </template>
  </AdaptiveDialog>
</template>
