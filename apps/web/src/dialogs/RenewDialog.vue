<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { battlefieldHash, dungeonRoute, positionLabels } from "../activity";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { characterClassName, classPresentation, locationName } from "../content/labels";
import { reservedText, useRestart } from "../composables/restart";
import { paceText } from "../pace";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";
import type { RestartResult } from "../composables/restart";

const router = useRouter();
const ui = useUiStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const restart = useRestart();
const pending = ref(false);
const outcomes = ref<RestartResult[] | null>(null);
const failure = ref("");

const idle = computed(() => (roster.characters ?? []).filter(({ id }) => restart.restartable.value.includes(id)));
// D-290: só a dungeon aceita novos trios; um trio anterior de Campos Verdes volta à renovação solo.
const trio = computed(() => idle.value.length === 3 ? restart.trioPlan(idle.value[0]?.id ?? "") : null);
const lastParty = computed(() => trio.value === null ? undefined : activities.byCharacter.get(idle.value[0]?.id ?? ""));
const formation = computed(() => trio.value?.formation);
const trioReserve = computed(() => trio.value === null ? "" : reservedText(restart.dungeonSupplies(trio.value.locationId).reserved));
const previews = computed(() => restart.soloPreviews(idle.value.map(({ id }) => id)));
/** Aviso de um trio iniciado (reserva reduzida pelo estoque), único para os três integrantes. */
const trioNote = ref<string | null>(null);
const canStart = computed(() => trio.value !== null || Boolean(activities.locations?.some(({ mode }) => mode === "solo")));

watch(() => ui.renewOpen, async (open) => {
  if (!open) return;
  outcomes.value = null;
  trioNote.value = null;
  failure.value = "";
  await activities.loadLocations().catch((error) => { failure.value = describeError(error); });
});

function nameOf(characterId: string): string {
  return characterClassName(roster.find(characterId)) ?? "Personagem";
}

function planOf(characterId: string): string {
  if (activities.locations === null) return "Carregando destino…";
  const preview = previews.value.get(characterId);
  if (!preview) return "Sem localidade solo liberada";
  const pace = preview.pace ? `, ritmo ${paceText[preview.pace].name}` : "";
  return `${locationName(preview.locationId)}${pace}, ${reservedText(preview.reserved)}${preview.paceNote ? `. ${preview.paceNote}` : ""}`;
}

async function renew(): Promise<void> {
  if (!canStart.value || pending.value) return;
  pending.value = true;
  failure.value = "";
  try {
    const run = await restart.restartMany(idle.value.map(({ id }) => id));
    if (run.trio !== undefined && run.results.every(({ ok }) => ok)) {
      // Com aviso, o diálogo fica aberto sobre a dungeon até o jogador concluir; sem aviso, fecha como antes.
      trioNote.value = run.results.find(({ note }) => note !== null)?.note ?? null;
      if (trioNote.value === null) ui.renewOpen = false;
      else outcomes.value = run.results.map((result) => ({ ...result, note: null }));
      await router.push(dungeonRoute(run.trio.id, battlefieldHash));
      return;
    }
    outcomes.value = run.results;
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
    :description="trioNote ? 'O trio voltou à dungeon.' : formation
      ? `${locationName(trio?.locationId ?? null)}. A formação é mantida por até 12 horas, ${trioReserve}.`
      : 'Cada personagem disponível inicia uma expedição solo com a última configuração lembrada (local e poções reservadas, limitadas ao estoque). As expedições continuam por até 12 horas offline.'"
  >
    <p v-if="outcomes && trioNote" role="status" class="mb-2 text-sm text-gold">{{ trioNote }}</p>
    <ul v-if="outcomes" class="grid gap-2" aria-live="polite">
      <li v-for="outcome in outcomes" :key="outcome.characterId" class="flex flex-wrap gap-x-2">
        <span class="font-bold">{{ nameOf(outcome.characterId) }}:</span>
        <span :class="outcome.ok ? 'text-moss' : 'text-ember'">{{ outcome.ok ? "atividade iniciada." : outcome.message }}</span>
        <span v-if="outcome.ok && outcome.note" class="text-sm text-ash">{{ outcome.note }}</span>
      </li>
    </ul>
    <template v-else>
      <ul v-if="lastParty?.party" class="grid gap-1">
        <li v-for="{ characterId, position } in lastParty.party" :key="characterId">
          <span class="mr-2 text-ash">{{ positionLabels[position] }}</span>
          <strong class="wrap-anywhere">{{ nameOf(characterId) }}</strong>
        </li>
      </ul>
      <ul v-else-if="idle.length" class="grid gap-2">
        <li v-for="character in idle" :key="character.id">
          <strong>{{ classPresentation[character.classId].name }}</strong>
          <span class="text-ash">, nível {{ character.level }}</span>
          <span class="block text-sm wrap-anywhere text-ash">{{ planOf(character.id) }}</span>
        </li>
      </ul>
      <p v-else class="text-ash">Todos os personagens já estão em atividade.</p>
      <p v-if="restart.professionIdle.value.length" class="mt-3 text-sm text-ash">
        {{ restart.professionIdle.value.length === 1 ? "1 personagem terminou" : `${restart.professionIdle.value.length} personagens terminaram` }}
        uma coleta ou fabricação e não entra aqui: reinicie em
        <RouterLink :to="{ name: 'professions' }" class="font-bold text-gold underline underline-offset-4" @click="ui.renewOpen = false">Profissões</RouterLink>.
      </p>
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
        :disabled="pending || idle.length === 0 || !canStart"
        @click="renew"
      >
        {{ pending ? "Iniciando…" : formation ? "Renovar trio" : `Iniciar ${idle.length === 1 ? "1 atividade" : `${idle.length} atividades`}` }}
      </button>
    </template>
  </AdaptiveDialog>
</template>
