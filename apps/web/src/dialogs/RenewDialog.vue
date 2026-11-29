<script setup lang="ts">
import { computed, ref, watch } from "vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { locationName } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { type RenewalOutcome, useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

/** Renovação coletiva manual (D-216): inicia a localidade para cada personagem sem atividade. */
const ui = useUiStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();
const pending = ref(false);
const outcomes = ref<RenewalOutcome[] | null>(null);

const idle = computed(() => (roster.characters ?? []).filter((character) => {
  const current = activities.byCharacter.get(character.id);
  return current === undefined || current.finishedAt !== null;
}));
const locationId = computed(() => activities.locations?.[0]?.id ?? null);

watch(() => ui.renewOpen, async (open) => {
  if (!open) return;
  outcomes.value = null;
  await activities.loadLocations().catch(() => undefined);
});

function nameOf(characterId: string): string {
  return roster.find(characterId)?.name ?? "Personagem";
}

async function renew(): Promise<void> {
  if (locationId.value === null) return;
  const target = locationId.value;
  pending.value = true;
  try {
    const results = await activities.renew(idle.value.map(({ id }) => id), target, (id) => intents.get(`${id}:${target}`));
    for (const result of results) if (result.ok) intents.settle(`${result.characterId}:${target}`);
    outcomes.value = results;
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog
    v-model:open="ui.renewOpen"
    title="Iniciar atividades livres"
    :description="`Cada personagem disponível inicia uma expedição em ${locationName(locationId)}, sem reserva de poções. A expedição continua por até 12 horas offline.`"
  >
    <ul v-if="outcomes" class="grid gap-2" aria-live="polite">
      <li v-for="outcome in outcomes" :key="outcome.characterId" class="flex flex-wrap gap-x-2">
        <span class="font-bold">{{ nameOf(outcome.characterId) }}:</span>
        <span :class="outcome.ok ? 'text-moss' : 'text-ember'">{{ outcome.ok ? "atividade iniciada." : outcome.message }}</span>
      </li>
    </ul>
    <template v-else>
      <ul v-if="idle.length" class="grid list-disc gap-1 pl-5">
        <li v-for="character in idle" :key="character.id">{{ character.name }}, nível {{ character.level }}</li>
      </ul>
      <p v-else class="text-ash">Todos os personagens já estão em atividade.</p>
    </template>
    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="ui.renewOpen = false">
        {{ outcomes ? "Concluir" : "Cancelar" }}
      </button>
      <button
        v-if="!outcomes"
        type="button"
        class="btn btn-primary pixel-frame"
        :disabled="pending || idle.length === 0 || locationId === null"
        @click="renew"
      >
        {{ pending ? "Iniciando…" : `Iniciar ${idle.length === 1 ? "1 atividade" : `${idle.length} atividades`}` }}
      </button>
    </template>
  </AdaptiveDialog>
</template>
