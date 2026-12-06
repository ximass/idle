<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { battlefieldHash, dungeonRoute, positionLabels, savedFormation } from "../activity";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { characterClassName, classPresentation, locationName } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { type RenewalOutcome, useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const router = useRouter();
const ui = useUiStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();
const pending = ref(false);
const outcomes = ref<RenewalOutcome[] | null>(null);
const failure = ref("");

const idle = computed(() => (roster.characters ?? []).filter((character) => {
  const current = activities.byCharacter.get(character.id);
  return current === undefined || current.finishedAt !== null;
}));
const lastParty = computed(() => {
  if (idle.value.length !== 3) return;
  const current = activities.byCharacter.get(idle.value[0]?.id ?? "");
  if (current?.party && current.finishedAt !== null && idle.value.every(({ id }) => activities.byCharacter.get(id)?.id === current.id)) {
    return current;
  }
});
// D-290: só a dungeon aceita novos trios; um trio anterior de Campos Verdes volta à renovação solo.
const formation = computed(() => activities.locations?.some(({ id, mode }) => id === lastParty.value?.locationId && mode === "trio")
  ? savedFormation(lastParty.value?.party) : undefined);
const locationId = computed(() => formation.value
  ? lastParty.value?.locationId ?? null
  : activities.locations?.find(({ mode }) => mode === "solo")?.id ?? null);

watch(() => ui.renewOpen, async (open) => {
  if (!open) return;
  outcomes.value = null;
  failure.value = "";
  await activities.loadLocations().catch((error) => { failure.value = describeError(error); });
});

function nameOf(characterId: string): string {
  return characterClassName(roster.find(characterId)) ?? "Personagem";
}

async function renew(): Promise<void> {
  if (locationId.value === null || pending.value) return;
  const target = locationId.value;
  const party = formation.value;
  pending.value = true;
  failure.value = "";
  try {
    if (party) {
      const intent = JSON.stringify([target, party, lastParty.value?.id]);
      const entered = await activities.startTrio(party, target, [], intents.get(intent));
      intents.settle(intent);
      ui.renewOpen = false;
      await router.push(dungeonRoute(entered.id, battlefieldHash));
      return;
    }
    const results = await activities.renew(idle.value.map(({ id }) => id), target, (id) => intents.get(`${id}:${target}`));
    for (const result of results) if (result.ok) intents.settle(`${result.characterId}:${target}`);
    outcomes.value = results;
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog
    v-model:open="ui.renewOpen"
    title="Iniciar atividades livres"
    :description="formation
      ? `${locationName(locationId)}. A formação é mantida por até 12 horas, sem reserva de poções.`
      : 'Cada personagem disponível inicia uma expedição solo, sem reserva de poções. As expedições continuam por até 12 horas offline.'"
  >
    <ul v-if="outcomes" class="grid gap-2" aria-live="polite">
      <li v-for="outcome in outcomes" :key="outcome.characterId" class="flex flex-wrap gap-x-2">
        <span class="font-bold">{{ nameOf(outcome.characterId) }}:</span>
        <span :class="outcome.ok ? 'text-moss' : 'text-ember'">{{ outcome.ok ? "atividade iniciada." : outcome.message }}</span>
      </li>
    </ul>
    <template v-else>
      <ul v-if="lastParty?.party" class="grid gap-1">
        <li v-for="{ characterId, position } in lastParty.party" :key="characterId">
          <span class="mr-2 text-ash">{{ positionLabels[position] }}</span>
          <strong class="wrap-anywhere">{{ nameOf(characterId) }}</strong>
        </li>
      </ul>
      <ul v-else-if="idle.length" class="grid list-disc gap-1 pl-5">
        <li v-for="character in idle" :key="character.id">{{ classPresentation[character.classId].name }}, nível {{ character.level }}</li>
      </ul>
      <p v-else class="text-ash">Todos os personagens já estão em atividade.</p>
    </template>
    <p v-if="failure" class="mt-3 text-ember" role="alert">{{ failure }}</p>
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
        {{ pending ? "Iniciando…" : formation ? "Renovar trio" : `Iniciar ${idle.length === 1 ? "1 atividade" : `${idle.length} atividades`}` }}
      </button>
    </template>
  </AdaptiveDialog>
</template>
