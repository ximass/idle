<script setup lang="ts">
import type { Character, ProfessionId } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import { describeError } from "../api/client";
import { itemPresentation, locationName } from "../content/labels";
import { gatheringProfessions, professionName, professionPresentation, nodeName } from "../content/professions";
import { createIntentKeys } from "../equipment";
import { formatBps, formatShortDuration } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useProfessionsStore } from "../stores/professions";
import FilterChips from "./FilterChips.vue";
import PixelIcon from "./PixelIcon.vue";

/** Nós de coleta do catálogo, com requisito de nível individual do personagem. */
const props = defineProps<{ character: Character }>();
const professions = useProfessionsStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();

const filter = ref<ProfessionId | "all">("all");
const starting = ref<string | null>(null);
const failure = ref<string | null>(null);

const filterOptions = [
  { id: "all", label: "Todas" },
  ...gatheringProfessions.map((id) => ({ id, label: professionName(id) })),
] as const;

function levelOf(id: ProfessionId): number | null {
  return professions.progress.get(props.character.id)?.professions.find(({ professionId }) => professionId === id)?.level ?? null;
}

const nodes = computed(() => (professions.catalog?.nodes ?? [])
  .filter(({ professionId }) => filter.value === "all" || professionId === filter.value)
  .toSorted((a, b) => gatheringProfessions.indexOf(a.professionId) - gatheringProfessions.indexOf(b.professionId)
    || a.minimumLevel - b.minimumLevel)
  .map((node) => {
    const current = levelOf(node.professionId);
    const yielded = itemPresentation(node.yield.itemId).name;
    const bonus = node.bonusDrop;
    return {
      node,
      name: nodeName(node.id),
      profession: professionPresentation[node.professionId],
      current,
      blocked: current !== null && current < node.minimumLevel,
      yielded: `${node.yield.quantity}× ${yielded}`,
      bonus: bonus === undefined ? null
        : `${formatBps(bonus.chanceBps)} de chance de +${bonus.quantity}× ${itemPresentation(bonus.itemId).name}`,
    };
  }));

async function start(nodeId: string): Promise<void> {
  if (starting.value !== null) return;
  const intent = `gathering:${props.character.id}:${nodeId}`;
  starting.value = nodeId;
  failure.value = null;
  try {
    await activities.startGathering(props.character.id, nodeId, intents.get(intent));
    intents.settle(intent);
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    starting.value = null;
  }
}
</script>

<template>
  <div>
    <p class="max-w-[60ch] text-sm text-ash">
      A coleta rende produtos e experiência a cada ciclo concluído, também offline, por até 12 horas. Você pode encerrá-la quando quiser.
    </p>
    <div class="mt-3">
      <FilterChips v-model="filter" :options="filterOptions" label="Filtrar nós por profissão" />
    </div>

    <p v-if="professions.catalog === null" role="status" class="mt-4 text-ash">Carregando o catálogo de profissões…</p>
    <p v-else-if="nodes.length === 0" class="mt-4 text-ash">Nenhum nó de coleta para este filtro.</p>
    <ul v-else class="mt-4 grid gap-3">
      <li v-for="entry in nodes" :key="entry.node.id" class="node pixel-frame" :class="{ blocked: entry.blocked }">
        <div class="flex items-start gap-3">
          <span class="grid size-12 shrink-0 place-items-center bg-ink text-gold" aria-hidden="true">
            <PixelIcon :name="entry.profession.icon" />
          </span>
          <div class="min-w-0">
            <h4 class="font-display text-heading text-parchment">{{ entry.name }}</h4>
            <p class="text-sm text-ash">{{ entry.profession.name }}, {{ locationName(entry.node.locationId) }}</p>
          </div>
        </div>
        <dl class="mt-3 grid gap-1 text-sm">
          <div class="row">
            <dt class="text-ash">Requisito</dt>
            <dd :class="entry.blocked ? 'text-ember' : ''">
              {{ entry.profession.name }} {{ entry.node.minimumLevel }}
              <template v-if="entry.current !== null">(seu nível: {{ entry.current }})</template>
            </dd>
          </div>
          <div class="row"><dt class="text-ash">Ciclo</dt><dd>{{ formatShortDuration(entry.node.cycleMs) }}</dd></div>
          <div class="row"><dt class="text-ash">Rende por ciclo</dt><dd>{{ entry.yielded }}</dd></div>
          <div class="row"><dt class="text-ash">Experiência por ciclo</dt><dd>{{ entry.node.experiencePerCycle }} XP</dd></div>
          <div v-if="entry.bonus" class="row"><dt class="text-ash">Bônus</dt><dd>{{ entry.bonus }}</dd></div>
        </dl>
        <p v-if="entry.blocked" class="mt-2 text-sm text-ember">
          Requer {{ entry.profession.name }} {{ entry.node.minimumLevel }} neste personagem.
        </p>
        <button
          type="button"
          class="btn btn-primary pixel-frame mt-3 w-full min-[30rem]:w-auto"
          :disabled="starting !== null || entry.blocked"
          :aria-label="`Coletar: ${entry.name}`"
          @click="start(entry.node.id)"
        >
          {{ starting === entry.node.id ? "Iniciando…" : "Coletar" }}
        </button>
      </li>
    </ul>
    <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
  </div>
</template>

<style scoped>
.node {
  --frame-fill: var(--color-slate);
  padding: 0.875rem;
}

.node.blocked {
  --frame-fill: var(--color-crypt);
}

.row {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0 0.75rem;
}

.row dd {
  text-align: right;
}
</style>
