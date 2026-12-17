<script setup lang="ts">
import { computed, watch } from "vue";
import { dungeonRoute } from "../activity";
import ActivityPanel from "../components/ActivityPanel.vue";
import StageMessage from "../components/StageMessage.vue";
import { isDungeon } from "../content/labels";
import { useStage } from "../stage";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";

/** Palco do herói: combate, coleta ou fabricação em tela cheia; livre, o herói à beira da fogueira. */
const props = defineProps<{ id: string }>();
const roster = useRosterStore();
const activities = useActivitiesStore();
const stage = useStage();
const character = computed(() => roster.find(props.id));
const current = computed(() => activities.byCharacter.get(props.id) ?? null);
const dungeon = computed(() => current.value && isDungeon(current.value.locationId) ? current.value : null);

// A rota do palco, não a global: com um painel aberto, só o palco muda.
watch(dungeon, (entry) => {
  const route = stage.route.value;
  if (entry && route.name === "expedition") void stage.replace(dungeonRoute(entry.id, route.hash));
}, { immediate: true });
</script>

<template>
  <StageMessage v-if="roster.characters === null" role="status">
    <p class="text-ash">Carregando o personagem…</p>
  </StageMessage>
  <StageMessage v-else-if="character === undefined">
    <h2 class="text-heading">Personagem não encontrado</h2>
    <p class="mt-2 text-ash">Abra o Mundo para ver os personagens ativos.</p>
    <RouterLink :to="{ name: 'expeditions' }" class="btn btn-secondary pixel-frame mt-3">Escolher local</RouterLink>
  </StageMessage>
  <template v-else-if="!dungeon">
    <StageMessage v-if="!activities.loaded" role="status">
      <p class="text-ash">Carregando a atividade…</p>
    </StageMessage>
    <ActivityPanel v-else :key="character.id" :current="current" :character="character" />
  </template>
</template>
