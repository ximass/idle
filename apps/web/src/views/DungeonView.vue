<script setup lang="ts">
import { type Activity, activity } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { ApiRequestError, describeError, request } from "../api/client";
import ActivityPanel from "../components/ActivityPanel.vue";
import DungeonDebrief from "../components/DungeonDebrief.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { isDungeon } from "../content/labels";
import { useActivitiesStore } from "../stores/activities";
import { useSessionStore } from "../stores/session";

const props = defineProps<{ activityId: string }>();
const activities = useActivitiesStore();
const session = useSessionStore();
const indexed = computed(() => [...activities.byCharacter.values()].find(({ id }) => id === props.activityId));
const fetched = ref<Activity | null>(null);
const current = computed(() => indexed.value ?? (fetched.value?.id === props.activityId ? fetched.value : null));
const failure = ref<string | null>(null);

watch([() => props.activityId, indexed], async ([id, known], _previous, onCleanup) => {
  failure.value = null;
  if (known) {
    fetched.value = known;
    return;
  }
  // Ao repetir, mantenha o diálogo montado até que ele abra a nova atividade.
  if (fetched.value?.id === id && fetched.value.finishedAt !== null) return;
  const controller = new AbortController();
  onCleanup(() => controller.abort());
  try {
    const entry = await request(`/activities/${encodeURIComponent(id)}`, activity, {
      token: session.token, signal: controller.signal,
    });
    if (!controller.signal.aborted) fetched.value = entry;
  } catch (error) {
    if (controller.signal.aborted) return;
    failure.value = error instanceof ApiRequestError && (error.status === 404 || error.status === 400)
      ? "Dungeon indisponível." : describeError(error);
  }
}, { immediate: true });
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <RouterLink :to="{ name: 'expeditions' }" class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone">
      <PixelIcon name="back" />
      Expedições
    </RouterLink>

    <p v-if="failure" role="alert" class="mt-4 text-ember">{{ failure }}</p>
    <p v-else-if="current === null" role="status" class="mt-4 text-ash">Carregando a dungeon…</p>
    <p v-else-if="!isDungeon(current.locationId) || !current.party" role="alert" class="mt-4 text-ember">Dungeon indisponível.</p>
    <template v-else>
      <DungeonDebrief v-if="current.finishedAt" :key="current.id + ':closed'" :activity="current" />
      <ActivityPanel :key="current.id" :current="current" />
      <DungeonDebrief v-if="!current.finishedAt" :key="current.id + ':active'" :activity="current" />
    </template>
  </div>
</template>
