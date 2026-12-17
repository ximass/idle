<script setup lang="ts">
import { type EncounterReplay, encounterReplay } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { dungeonRoute } from "../activity";
import { ApiRequestError, describeError, request } from "../api/client";
import PixelIcon from "../components/PixelIcon.vue";
import ReplayPlayer from "../components/ReplayPlayer.vue";
import { characterClassName, classPresentation, isDungeon, monsterNames } from "../content/labels";
import { formatDuration } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useSessionStore } from "../stores/session";

const props = defineProps<{ id?: string; activityId: string; dungeon?: boolean }>();
const session = useSessionStore();
const roster = useRosterStore();

const replay = ref<EncounterReplay | null>(null);
const failure = ref<string | null>(null);
const empty = ref(false);

watch(() => props.activityId, async (id, _previous, onCleanup) => {
  replay.value = null;
  failure.value = null;
  empty.value = false;
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  try {
    replay.value = await request(`/activities/${encodeURIComponent(id)}/replay`, encounterReplay, { token: session.token, signal: controller.signal });
  } catch (error) {
    if (controller.signal.aborted) return;
    if (error instanceof ApiRequestError && error.status === 404) empty.value = true;
    else failure.value = describeError(error);
  }
}, { immediate: true });

const character = computed(() => props.id === undefined ? undefined : roster.find(props.id));
const activities = useActivitiesStore();
/** Atividade conhecida da conta: dá a localidade do cenário. Atividades antigas sem registro local usam o cenário do monstro. */
const knownActivity = computed(() => [...activities.byCharacter.values()].find((entry) => entry.id === props.activityId));
const inDungeon = computed(() => props.dungeon || isDungeon(knownActivity.value?.locationId ?? null));
const trio = computed(() => replay.value?.combatants.filter(({ side }) => side === "player").length === 3);
const outcomeText = computed(() => {
  const outcome = replay.value?.outcome;
  if (outcome === "victory") return replay.value?.dungeonCleared ? "Dungeon concluída" : "Vitória";
  if (outcome === "defeat") return "Derrota";
  return trio.value ? "Empate" : "Empate no tempo limite";
});
const monster = computed(() => monsterNames[replay.value?.monsterId ?? ""] ?? replay.value?.monsterId ?? "");

function nameOf(id: string): string {
  const combatant = replay.value?.combatants.find((entry) => entry.id === id);
  if (combatant?.side === "player") return characterClassName(roster.find(id)) ?? (combatant.classId ? classPresentation[combatant.classId].name : "Personagem");
  if (combatant?.monsterId) return monsterNames[combatant.monsterId] ?? combatant.monsterId;
  return monster.value;
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <RouterLink
      :to="inDungeon ? dungeonRoute(activityId) : { name: 'expedition', params: { id } }"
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
        <h2 class="text-title">{{ trio ? "Combate em trio" : `${characterClassName(character) ?? "Personagem"} contra ${monster}` }}</h2>
        <p class="text-ash">
          Encontro {{ replay.encounterIndex + 1 }}, aos {{ formatDuration(replay.startedAtMs) }} de atividade.
          Duração de {{ (replay.durationMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) }} s.
        </p>
      </header>
      <ReplayPlayer :replay="replay" :outcome-text="outcomeText" :name-of="nameOf" :location-id="knownActivity?.locationId" />
    </template>
  </div>
</template>
