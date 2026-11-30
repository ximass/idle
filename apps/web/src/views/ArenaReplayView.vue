<script setup lang="ts">
import { type TrainingReplay, trainingReplay } from "@medieval-rpg/contracts";
import { computed, onMounted, ref } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import PixelIcon from "../components/PixelIcon.vue";
import ReplayPlayer from "../components/ReplayPlayer.vue";
import { trainingOutcomeLabels } from "../arena";
import { classPresentation } from "../content/labels";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";

const props = defineProps<{ matchId: string }>();
const session = useSessionStore();
const roster = useRosterStore();

const replay = ref<TrainingReplay | null>(null);
const failure = ref<string | null>(null);
const missing = ref(false);

onMounted(async () => {
  try {
    replay.value = await request(`/arena/training/${props.matchId}/replay`, trainingReplay, { token: session.token });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) missing.value = true;
    else failure.value = describeError(error);
  }
});

const outcomeText = computed(() => (replay.value === null ? "" : trainingOutcomeLabels[replay.value.outcome]));

function nameOf(id: string): string {
  const combatant = replay.value?.combatants.find((entry) => entry.id === id);
  const className = combatant?.classId ? classPresentation[combatant.classId].name : "Personagem";
  if (combatant?.side === "player") return roster.find(id)?.name ?? className;
  return `${className} de referência`;
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <RouterLink :to="{ name: 'arena' }" class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone">
      <PixelIcon name="back" />
      Voltar à arena
    </RouterLink>

    <p v-if="failure" role="alert" class="mt-4 text-ember">{{ failure }}</p>
    <div v-else-if="missing" class="mt-4">
      <h2 class="text-heading">Treino indisponível</h2>
      <p class="mt-2 text-ash">A arena guarda apenas os treinos mais recentes da conta.</p>
    </div>
    <p v-else-if="replay === null" class="mt-4 text-ash">Carregando o treino…</p>

    <template v-else>
      <header class="mt-3">
        <h2 class="text-title">Treino contra trio de referência</h2>
        <p class="text-ash">
          Adversários de nível {{ replay.opponent.level }}.
          Duração de {{ (replay.durationMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) }} s.
          Vida e mana começam cheias, sem consumíveis.
        </p>
      </header>
      <ReplayPlayer :replay="replay" :outcome-text="outcomeText" :name-of="nameOf" />
    </template>
  </div>
</template>
