<script setup lang="ts">
import { type EncounterReplay, encounterReplay } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { dungeonRoute } from "../activity";
import { ApiRequestError, describeError, request } from "../api/client";
import PixelIcon from "../components/PixelIcon.vue";
import ReplayPlayer from "../components/ReplayPlayer.vue";
import StageMessage from "../components/StageMessage.vue";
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
const ended = computed(() => !!knownActivity.value?.finishedAt);
const inDungeon = computed(() => props.dungeon || isDungeon(knownActivity.value?.locationId ?? null));
const trio = computed(() => replay.value?.combatants.filter(({ side }) => side === "player").length === 3);
const outcomeText = computed(() => {
  const outcome = replay.value?.outcome;
  if (outcome === "victory") return replay.value?.dungeonCleared ? "Dungeon concluída" : "Vitória";
  if (outcome === "defeat") return "Derrota";
  return trio.value ? "Empate" : "Empate no tempo limite";
});
const back = computed(() => inDungeon.value ? dungeonRoute(props.activityId) : { name: "expedition", params: { id: props.id } });
const backLabel = computed(() => inDungeon.value ? "Voltar à dungeon" : "Voltar à expedição");
const monster = computed(() => monsterNames[replay.value?.monsterId ?? ""] ?? replay.value?.monsterId ?? "");
const title = computed(() => {
  if (trio.value) return "Combate em trio";
  const hero = characterClassName(character.value) ?? "Personagem";
  const waves = replay.value?.waves;
  if (!waves) return `${hero} contra ${monster.value}`;
  return `${hero} contra ${waves.total} ondas`;
});

function nameOf(id: string): string {
  const combatant = replay.value?.combatants.find((entry) => entry.id === id);
  if (combatant?.side === "player") return characterClassName(roster.find(id)) ?? (combatant.classId ? classPresentation[combatant.classId].name : "Personagem");
  if (combatant?.monsterId) return monsterNames[combatant.monsterId] ?? combatant.monsterId;
  return monster.value;
}
</script>

<template>
  <StageMessage v-if="failure" role="alert">
    <p class="text-ember">{{ failure }}</p>
    <RouterLink :to="back" class="btn btn-secondary pixel-frame mt-3">{{ backLabel }}</RouterLink>
  </StageMessage>
  <StageMessage v-else-if="empty">
    <!-- Um resultado com abates não garante replay: ele só existe quando um combate inteiro termina. -->
    <h2 class="text-heading">{{ ended ? "Sem replay desta atividade" : "Nenhum combate concluído ainda" }}</h2>
    <p class="mt-2 text-ash">
      <template v-if="ended">Ela terminou antes de o primeiro combate ser concluído. O que foi obtido continua no resultado.</template>
      <template v-else>O replay aparece quando o primeiro combate terminar. Se a atividade parar antes disso, não haverá replay.</template>
    </p>
    <RouterLink :to="back" class="btn btn-secondary pixel-frame mt-3">{{ backLabel }}</RouterLink>
  </StageMessage>
  <StageMessage v-else-if="replay === null" role="status">
    <p class="text-ash">Carregando o combate…</p>
  </StageMessage>
  <ReplayPlayer v-else :replay="replay" :outcome-text="outcomeText" :name-of="nameOf" :location-id="knownActivity?.locationId">
    <template #header>
      <RouterLink :to="back" class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone">
        <PixelIcon name="back" />
        {{ backLabel }}
      </RouterLink>
      <h2 class="text-heading">{{ title }}</h2>
      <p class="text-sm text-ash">
        Encontro {{ replay.encounterIndex + 1 }}, aos {{ formatDuration(replay.startedAtMs) }} de atividade.
        Duração de {{ (replay.durationMs / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) }} s.
      </p>
    </template>
  </ReplayPlayer>
</template>
