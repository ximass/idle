<script setup lang="ts">
import { computed } from "vue";
import TeamRoster from "../components/TeamRoster.vue";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const roster = useRosterStore();
const activities = useActivitiesStore();
const ui = useUiStore();
const idleCount = computed(() => (roster.characters ?? []).filter((character) => {
  const current = activities.byCharacter.get(character.id);
  return current === undefined || current.finishedAt !== null;
}).length);
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <p class="max-w-[52ch] min-w-0 flex-[1_1_16rem] text-ash">
        Até três personagens, cada um de uma classe. Toque em um personagem para ver a atividade, os atributos e o equipamento.
      </p>
      <button v-if="idleCount > 0" type="button" class="btn btn-primary pixel-frame" @click="ui.renewOpen = true">
        Iniciar atividades livres
      </button>
    </div>
    <div class="mt-5 md:[&_ul]:grid-cols-2 lg:[&_ul]:grid-cols-3">
      <TeamRoster />
    </div>
  </div>
</template>
