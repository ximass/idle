<script setup lang="ts">
import { computed, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { dungeonRoute, isProfessionActivity } from "../activity";
import ActivityPanel from "../components/ActivityPanel.vue";
import CharacterOverview from "../components/CharacterOverview.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { isDungeon } from "../content/labels";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";

const props = defineProps<{ id: string }>();
const roster = useRosterStore();
const activities = useActivitiesStore();
const route = useRoute();
const router = useRouter();
const character = computed(() => roster.find(props.id));
const current = computed(() => activities.byCharacter.get(props.id) ?? null);
const dungeon = computed(() => current.value && isDungeon(current.value.locationId) ? current.value : null);

watch(dungeon, (entry) => {
  if (entry && route.name === "expedition") void router.replace(dungeonRoute(entry.id, route.hash));
}, { immediate: true });

// Coleta e fabricação pertencem às profissões; o retorno leva à gestão delas.
const profession = computed(() => isProfessionActivity(current.value));
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <RouterLink
      :to="profession ? { name: 'professions', query: { personagem: props.id } } : { name: 'expeditions' }"
      class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone"
    >
      <PixelIcon name="back" />
      {{ profession ? "Profissões" : "Expedições" }}
    </RouterLink>

    <p v-if="roster.characters === null" role="status" class="mt-4 text-ash">Carregando o personagem…</p>
    <div v-else-if="character === undefined" class="mt-4">
      <h2 class="text-heading">Personagem não encontrado</h2>
      <p class="mt-2 text-ash">Volte à lista de expedições para ver os personagens ativos.</p>
    </div>
    <template v-else-if="!dungeon">
      <CharacterOverview :character="character" :compact="activities.isActive(character.id)" />
      <p v-if="!activities.loaded" role="status" class="mt-4 text-ash">Carregando a atividade…</p>
      <div v-else class="mt-5">
        <ActivityPanel :key="character.id" :current="current" :character="character" />
      </div>
    </template>
  </div>
</template>
