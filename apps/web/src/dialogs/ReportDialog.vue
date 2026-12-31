<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { battlefieldHash, dungeonRoute } from "../activity";
import ActivityResultList from "../components/ActivityResultList.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import { characterClassName, locationName } from "../content/labels";
import { showNotice } from "../composables/hudNotice";
import { type RestartResult, useRestart } from "../composables/restart";
import { describeError } from "../api/client";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

/** Relatório consolidado das liquidações desde o último resumo (D-223). */
const activities = useActivitiesStore();
const roster = useRosterStore();
const ui = useUiStore();
const router = useRouter();
const restart = useRestart();
const restarting = ref(false);
const showRestart = ref(false);
const outcomes = ref<RestartResult[] | null>(null);
const failure = ref("");

const open = computed({
  get: () => activities.report !== null,
  set: (value: boolean) => {
    if (!value) activities.acknowledgeReport();
  },
});
const selectedId = ref("");
const entries = computed(() => (activities.report?.characters ?? []).map((entry) => ({
  ...entry, character: roster.find(entry.characterId) ?? null,
})));

const choices = computed(() => [
  ...entries.value.map(entry => {
    const name = characterClassName(entry.character) ?? "Personagem dispensado";
    return { id: entry.characterId, label: entry.finishedActivities ? `${name} · ${finishedCount(entry.finishedActivities)}` : name };
  }),
  ...(activities.report?.parties ?? []).map(party => ({ id: party.activityId, label: locationName(party.locationId) })),
]);
const currentId = computed(() => choices.value.find(row => row.id === selectedId.value)?.id ?? choices.value[0]?.id);
const shownEntries = computed(() => entries.value.filter(entry => entry.characterId === currentId.value));
const shownParties = computed(() => (activities.report?.parties ?? []).filter(party => party.activityId === currentId.value));

// Cada abertura do relatório começa sem resultado de reinício anterior.
watch(() => activities.report, () => {
  selectedId.value = "";
  outcomes.value = null;
  showRestart.value = false;
  failure.value = "";
});

/** Há itens (pilhas ou equipamentos) liquidados no período: o atalho leva direto aos drops. */
const hasItems = computed(() => {
  const results = [...(activities.report?.characters ?? []), ...(activities.report?.parties ?? [])];
  return results.some(({ loot, equipmentGrants, equipmentDrops }) => loot.length > 0 || equipmentGrants.length > 0 || (equipmentDrops?.length ?? 0) > 0);
});
const freeHeroes = computed(() => (roster.characters ?? []).filter(({ id }) => restart.restartable.value.includes(id)));
const professionFree = computed(() => restart.professionIdle.value.length);

function finishedCount(count: number): string {
  return count === 1 ? "1 atividade encerrada" : `${count} atividades encerradas`;
}

function selectReport(value: string): void {
  showRestart.value = value === "restart";
  if (!showRestart.value) selectedId.value = value;
}

function nameOf(characterId: string): string {
  return characterClassName(roster.find(characterId)) ?? "Personagem";
}

function showDrops(): void {
  open.value = false;
  ui.requestDrops();
}

/** Reinício manual (D-288) dos heróis livres, um resultado por herói (D-216); um trio guardado volta à dungeon. */
async function restartAll(): Promise<void> {
  if (restarting.value || freeHeroes.value.length === 0) return;
  restarting.value = true;
  failure.value = "";
  try {
    const run = await restart.restartMany(freeHeroes.value.map(({ id }) => id));
    outcomes.value = run.results;
    showRestart.value = true;
    if (run.trio !== undefined && run.results.every(({ ok }) => ok)) {
      // A reserva reduzida vale para o trio inteiro: o aviso sai do diálogo e acompanha o jogador até a dungeon.
      const note = run.results.find((result) => result.note !== null)?.note;
      open.value = false;
      if (note) showNotice(`Trio de volta à dungeon. ${note}`);
      await router.push(dungeonRoute(run.trio.id, battlefieldHash));
    }
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    restarting.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog v-model:open="open" title="Resumo de atividades" description="Resultados já liquidados e entregues à sua conta.">
    <label v-if="choices.length > 1 || outcomes" class="mb-2 grid gap-1 text-sm text-ash">
      Resultado de
      <select class="field" :value="showRestart ? 'restart' : currentId" @change="selectReport(($event.target as HTMLSelectElement).value)">
        <option v-if="outcomes" value="restart">Reinício das atividades</option>
        <option v-for="row in choices" :key="row.id" :value="row.id">{{ row.label }}</option>
      </select>
    </label>
    <ul v-if="!showRestart" class="grid gap-3">
      <li v-for="entry in shownEntries" :key="entry.characterId" class="grid gap-3">
        <div v-if="choices.length <= 1 && !outcomes" class="flex items-center gap-3">
          <ClassSigil v-if="entry.character" :class-id="entry.character.classId" />
          <div class="min-w-0">
            <p class="truncate font-display text-heading text-parchment">{{ characterClassName(entry.character) ?? "Personagem dispensado" }}</p>
            <p v-if="entry.finishedActivities > 0" class="text-sm text-ash">
              {{ finishedCount(entry.finishedActivities) }}
            </p>
          </div>
        </div>
        <ActivityResultList :result="entry" compact />
      </li>
      <li v-for="party in shownParties" :key="party.activityId" class="grid gap-3">
        <div>
          <p class="font-display text-heading text-parchment">{{ locationName(party.locationId) }}</p>
          <p v-if="party.finished" class="text-sm text-ash">Atividade do trio encerrada</p>
        </div>
        <ActivityResultList :result="party" shared compact />
      </li>
    </ul>
    <section v-if="outcomes && showRestart" class="mt-5 grid gap-2 border-t border-iron pt-4" aria-labelledby="report-restart" data-testid="report-restart">
      <h3 id="report-restart" class="font-bold text-ash">Reinício</h3>
      <ul class="grid gap-2" aria-live="polite">
        <li v-for="outcome in outcomes" :key="outcome.characterId" class="flex flex-wrap gap-x-2">
          <span class="font-bold">{{ nameOf(outcome.characterId) }}:</span>
          <span :class="outcome.ok ? 'text-moss' : 'text-ember'">{{ outcome.ok ? "atividade iniciada." : outcome.message }}</span>
          <span v-if="outcome.ok && outcome.note" class="text-sm text-ash">{{ outcome.note }}</span>
        </li>
      </ul>
    </section>
    <p v-else-if="professionFree > 0" class="mt-4 text-sm text-ash">
      {{ professionFree === 1 ? "1 personagem terminou" : `${professionFree} personagens terminaram` }} uma coleta ou fabricação:
      reinicie em Profissões.
    </p>
    <p v-if="failure" class="mt-3 text-ember" role="alert">{{ failure }}</p>
    <template #footer>
      <button v-if="hasItems" type="button" class="btn btn-secondary pixel-frame" aria-haspopup="dialog" @click="showDrops">Ver drops</button>
      <button type="button" class="btn pixel-frame" :class="freeHeroes.length > 0 && !outcomes ? 'btn-secondary' : 'btn-primary'" @click="open = false">Continuar</button>
      <button v-if="freeHeroes.length > 0 && !outcomes" type="button" class="btn btn-primary pixel-frame" :disabled="restarting" @click="restartAll">
        {{ restarting ? "Reiniciando…" : freeHeroes.length === 1 ? "Reiniciar" : "Reiniciar todos" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>