<script setup lang="ts">
import { computed } from "vue";
import ActivityPanel from "../components/ActivityPanel.vue";
import CharacterOverview from "../components/CharacterOverview.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";

const props = defineProps<{ id: string }>();
const roster = useRosterStore();
const activities = useActivitiesStore();
const character = computed(() => roster.find(props.id));
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <RouterLink :to="{ name: 'expeditions' }" class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone">
      <PixelIcon name="back" />
      Expedições
    </RouterLink>

    <p v-if="roster.characters === null" role="status" class="mt-4 text-ash">Carregando o personagem…</p>
    <div v-else-if="character === undefined" class="mt-4">
      <h2 class="text-heading">Personagem não encontrado</h2>
      <p class="mt-2 text-ash">Volte à lista de expedições para ver os personagens ativos.</p>
    </div>
    <template v-else>
      <CharacterOverview :character="character" :compact="activities.isActive(character.id)" />
      <p v-if="!activities.loaded" role="status" class="mt-4 text-ash">Carregando a atividade…</p>
      <div v-else class="mt-5">
        <ActivityPanel :key="character.id" :character="character" />
      </div>
    </template>
  </div>
</template>
