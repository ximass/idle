<script setup lang="ts">
import { type RankedReplay, rankedReplay, type TrainingReplay, trainingReplay } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import PixelIcon from "../components/PixelIcon.vue";
import ReplayPlayer from "../components/ReplayPlayer.vue";
import { trainingOutcomeLabels } from "../arena";
import { characterClassName, classPresentation } from "../content/labels";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";

const props = defineProps<{ matchId: string; ranked?: boolean }>();
const session = useSessionStore();
const roster = useRosterStore();

const replay = ref<TrainingReplay | RankedReplay | null>(null);
const failure = ref<string | null>(null);
const missing = ref(false);

watch(() => [props.matchId, props.ranked], async (_current, _previous, onCleanup) => {
  let cancelled = false;
  onCleanup(() => { cancelled = true; });
  replay.value = null;
  failure.value = null;
  missing.value = false;
  try {
    const options = { token: session.token };
    const next = props.ranked
      ? await request(`/arena/ranked/${props.matchId}/replay`, rankedReplay, options)
      : await request(`/arena/training/${props.matchId}/replay`, trainingReplay, options);
    if (!cancelled) replay.value = next;
  } catch (error) {
    if (cancelled) return;
    if (error instanceof ApiRequestError && error.status === 404) missing.value = true;
    else failure.value = describeError(error);
  }
}, { immediate: true });

const outcomeText = computed(() => (replay.value === null ? "" : trainingOutcomeLabels[replay.value.outcome]));

function nameOf(id: string): string {
  const combatant = replay.value?.combatants.find((entry) => entry.id === id);
  const className = combatant?.classId ? classPresentation[combatant.classId].name : "Personagem";
  if (combatant?.side === "player") return characterClassName(roster.find(id)) ?? className;
  return props.ranked ? className : `${className} de referência`;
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
      <h2 class="text-heading">{{ ranked ? "Partida indisponível" : "Treino indisponível" }}</h2>
      <p v-if="!ranked" class="mt-2 text-ash">A arena guarda apenas os treinos mais recentes da conta.</p>
    </div>
    <p v-else-if="replay === null" class="mt-4 text-ash">Carregando o combate…</p>

    <template v-else>
      <header class="mt-3">
        <h2 class="text-title">{{ "side" in replay ? "Partida ranqueada" : "Treino contra trio de referência" }}</h2>
        <p class="text-ash">
          <template v-if="'side' in replay">
            {{ replay.side === "offense" ? "Ataque" : "Defesa" }} · Elo {{ replay.ratingBefore }} → {{ replay.ratingAfter }}.
          </template>
          <template v-else>Adversários de nível {{ replay.opponent.level }}.</template>
          Duração de {{ (replay.durationMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) }} s.
          Vida e mana começam cheias, sem consumíveis.
        </p>
      </header>
      <ReplayPlayer :replay="replay" :outcome-text="outcomeText" :name-of="nameOf" />
    </template>
  </div>
</template>
