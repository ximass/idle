<script setup lang="ts">
import { type EncounterReplay, encounterReplay } from "@medieval-rpg/contracts";
import { computed, onMounted, ref } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import PixelIcon from "../components/PixelIcon.vue";
import ReplayPlayer from "../components/ReplayPlayer.vue";
import { classPresentation, isDungeon, monsterNames } from "../content/labels";
import { formatDuration } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";

const props = defineProps<{ id: string; activityId: string }>();
const session = useSessionStore();
const roster = useRosterStore();

const replay = ref<EncounterReplay | null>(null);
const failure = ref<string | null>(null);
const empty = ref(false);

onMounted(async () => {
  try {
    replay.value = await request(`/activities/${props.activityId}/replay`, encounterReplay, { token: session.token });
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) empty.value = true;
    else failure.value = describeError(error);
  }
});

const character = computed(() => roster.find(props.id));
const activities = useActivitiesStore();
const inDungeon = computed(() => isDungeon(activities.byCharacter.get(props.id)?.locationId ?? null));
const trio = computed(() => replay.value?.combatants.filter(({ side }) => side === "player").length === 3);
const outcomeText = computed(() => {
  const outcome = replay.value?.outcome;
  if (outcome === "victory") return "Vitória";
  if (outcome === "defeat") return "Derrota";
  return trio.value ? "Empate" : "Empate no tempo limite";
});
const monster = computed(() => monsterNames[replay.value?.monsterId ?? ""] ?? replay.value?.monsterId ?? "");

function nameOf(id: string): string {
  const combatant = replay.value?.combatants.find((entry) => entry.id === id);
  if (combatant?.side === "player") return roster.find(id)?.name ?? (combatant.classId ? classPresentation[combatant.classId].name : "Personagem");
  if (combatant?.monsterId) return monsterNames[combatant.monsterId] ?? combatant.monsterId;
  return monster.value;
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <RouterLink
      :to="{ name: 'expedition', params: { id: props.id } }"
      class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone"
    >
      <PixelIcon name="back" />
      {{ inDungeon ? "Voltar à dungeon" : "Voltar à expedição" }}
    </RouterLink>

    <p v-if="failure" role="alert" class="mt-4 text-ember">{{ failure }}</p>
    <div v-else-if="empty" class="mt-4">
      <h2 class="text-heading">Nenhum combate concluído ainda</h2>
      <p class="mt-2 text-ash">O último encontro aparece aqui depois que o servidor liquidar o primeiro trecho da atividade.</p>
    </div>
    <p v-else-if="replay === null" class="mt-4 text-ash">Carregando o combate…</p>

    <template v-else>
      <header class="mt-3">
        <h2 class="text-title">{{ trio ? "Combate em trio" : `${character?.name ?? "Personagem"} contra ${monster}` }}</h2>
        <p class="text-ash">
          Encontro {{ replay.encounterIndex + 1 }}, aos {{ formatDuration(replay.startedAtMs) }} de atividade.
          Duração de {{ (replay.durationMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) }} s.
        </p>
      </header>
      <ReplayPlayer :replay="replay" :outcome-text="outcomeText" :name-of="nameOf" />
    </template>
  </div>
</template>
