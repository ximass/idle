<script setup lang="ts">
import type { ProfessionKind, ProfessionProgress } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { describeError } from "../api/client";
import { professionKindNames, professionPresentation } from "../content/professions";
import { formatDecimal } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useProfessionsStore } from "../stores/professions";
import PixelIcon from "./PixelIcon.vue";

/** Nível e XP individuais do personagem nas profissões, lidos do servidor. */
const props = defineProps<{ characterId: string; kind?: ProfessionKind }>();
const professions = useProfessionsStore();
const activities = useActivitiesStore();

const failure = ref<string | null>(null);
const loading = ref(false);

const entries = computed(() => professions.progress.get(props.characterId)?.professions ?? null);
const groups = computed(() => {
  const all = entries.value;
  if (all === null) return [];
  return (["gathering", "crafting"] as const)
    .filter((kind) => props.kind === undefined || props.kind === kind)
    .map((kind) => ({ kind, name: professionKindNames[kind], entries: all.filter((entry) => entry.kind === kind) }));
});

function ratio(entry: ProfessionProgress): number {
  const total = BigInt(entry.experienceToNextLevel);
  if (total <= 0n) return 0;
  return Number((BigInt(entry.experienceIntoLevel) * 1000n) / total) / 1000;
}

async function load(): Promise<void> {
  loading.value = true;
  failure.value = null;
  try {
    await professions.loadProgress(props.characterId);
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    loading.value = false;
  }
}

// O XP é liquidado quando a atividade é reconciliada, encerrada ou termina.
const stamp = computed(() => {
  const activity = activities.byCharacter.get(props.characterId);
  return `${props.characterId}:${activity?.id}:${activity?.processedMs}:${activity?.finishedAt}`;
});
watch(stamp, load, { immediate: true });
</script>

<template>
  <div>
    <p v-if="failure" role="alert" class="flex flex-wrap items-center gap-3 text-ember">
      {{ failure }}
      <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
    </p>
    <p v-else-if="entries === null" role="status" class="text-ash">Carregando profissões…</p>
    <div v-else class="grid gap-4">
      <section v-for="group in groups" :key="group.kind" :aria-label="group.name">
        <h4 v-if="props.kind === undefined" class="font-bold text-ash">{{ group.name }}</h4>
        <ul class="levels mt-1.5">
          <li v-for="entry in group.entries" :key="entry.professionId" class="level">
            <span class="grid size-10 shrink-0 place-items-center bg-ink text-gold" aria-hidden="true">
              <PixelIcon :name="professionPresentation[entry.professionId].icon" />
            </span>
            <div class="min-w-0 flex-1">
              <div class="flex items-baseline justify-between gap-2">
                <span class="truncate font-bold text-parchment">{{ professionPresentation[entry.professionId].name }}</span>
                <span class="shrink-0 font-bold">Nível {{ entry.level }}</span>
              </div>
              <div
                class="bar mt-1"
                role="meter"
                :aria-label="`Experiência em ${professionPresentation[entry.professionId].name}`"
                :aria-valuenow="Number(entry.experienceIntoLevel)"
                aria-valuemin="0"
                :aria-valuemax="Number(entry.experienceToNextLevel)"
                :aria-valuetext="`${formatDecimal(entry.experienceIntoLevel)} de ${formatDecimal(entry.experienceToNextLevel)} XP`"
              >
                <div class="fill" :style="{ width: `${ratio(entry) * 100}%` }" />
              </div>
              <p class="mt-0.5 text-sm text-ash">
                {{ formatDecimal(entry.experienceIntoLevel) }} / {{ formatDecimal(entry.experienceToNextLevel) }} XP
              </p>
            </div>
          </li>
        </ul>
      </section>
    </div>
  </div>
</template>

<style scoped>
.levels {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
  gap: 0.625rem;
}

.level {
  display: flex;
  min-width: 0;
  align-items: flex-start;
  gap: 0.625rem;
  padding: 0.5rem;
  border: 1px solid var(--color-iron);
  background: var(--color-slate);
}

.bar {
  height: 8px;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.fill {
  height: 100%;
  background-color: var(--color-gold);
  background-image: repeating-linear-gradient(90deg, transparent 0 3px, rgb(0 0 0 / 0.28) 3px 4px);
}

@media (width < 48rem) {
 .levels { grid-template-columns:repeat(2,minmax(0,1fr)); gap:.35rem; }
 .level { padding:.35rem; gap:.2rem; }
 .level > span { display:none; }
 .level .items-baseline { flex-wrap:wrap; gap:0 .35rem; }
 .level .truncate { white-space:normal; overflow-wrap:anywhere; }
}
</style>
