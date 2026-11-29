<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { computed, nextTick, ref } from "vue";
import { activityEndLabels } from "../activity";
import { describeError } from "../api/client";
import { locationName } from "../content/labels";
import { useActivitiesStore } from "../stores/activities";
import ActivityResultList from "./ActivityResultList.vue";
import ActivityStartForm from "./ActivityStartForm.vue";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import LiveCombat from "./LiveCombat.vue";

const props = defineProps<{ character: Character }>();
const activities = useActivitiesStore();

const current = computed(() => activities.byCharacter.get(props.character.id) ?? null);

const starting = ref(false);
const failure = ref<string | null>(null);
const battlefield = ref<HTMLElement | null>(null);

async function focusBattlefield(): Promise<void> {
  await nextTick();
  const bounds = battlefield.value?.getBoundingClientRect();
  if (bounds && (bounds.top < 0 || bounds.top > window.innerHeight / 2)) {
    battlefield.value?.scrollIntoView({ block: "start" });
  }
}

const stopOpen = ref(false);
const stopping = ref(false);
const stopFailure = ref<string | null>(null);

async function stop(): Promise<void> {
  if (current.value === null) return;
  stopping.value = true;
  stopFailure.value = null;
  try {
    await activities.stop(current.value.id);
    stopOpen.value = false;
  } catch (error) {
    stopFailure.value = describeError(error);
  } finally {
    stopping.value = false;
  }
}

async function refreshFinished(): Promise<void> {
  try {
    await activities.sync();
  } catch (error) {
    failure.value = describeError(error);
  }
}

function clock(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}
</script>

<template>
  <div class="grid gap-6">
    <section v-if="!starting && current && current.finishedAt === null" ref="battlefield" aria-labelledby="activity-current">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 id="activity-current" class="text-heading">{{ locationName(current.locationId) }}</h3>
        <p class="text-ash">{{ current.stopMs === null ? "Em expedição" : "Encerrando expedição" }}</p>
      </div>
      <LiveCombat v-if="current.stopMs === null" :key="current.id"
        :activity-id="current.id" :character="character" @finished="refreshFinished" />
      <p class="mt-2 text-sm text-ash">Iniciada em {{ clock(current.startedAt) }}.</p>

      <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
      <h4 class="mt-5 font-bold text-ash">Resultado confirmado até agora</h4>
      <div class="mt-2">
        <ActivityResultList :result="current.result" />
      </div>

      <div class="mt-5 flex flex-wrap gap-3">
        <RouterLink
          :to="{ name: 'replay', params: { id: props.character.id, activityId: current.id } }"
          class="btn btn-secondary pixel-frame"
        >
          Ver último combate
        </RouterLink>
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="activities.syncing" @click="activities.sync()">
          {{ activities.syncing ? "Sincronizando…" : "Sincronizar" }}
        </button>
        <button type="button" class="btn btn-danger pixel-frame" @click="stopOpen = true">Parar atividade</button>
      </div>
      <p class="mt-3 text-sm text-ash">Trocar equipamento ou aplicar pontos também encerra a atividade.</p>
    </section>

    <template v-else>
      <section v-if="current?.finishedAt" aria-labelledby="activity-last">
        <h3 id="activity-last" class="text-heading">Última atividade</h3>
        <p class="mt-1 text-ash">{{ locationName(current.locationId) }}, encerrada em {{ clock(new Date(Date.parse(current.startedAt) + current.processedMs).toISOString()) }}.</p>
        <p v-if="current.endReason" class="mt-1 font-bold text-bone">{{ activityEndLabels[current.endReason] }}</p>
        <div class="mt-3">
          <ActivityResultList :result="current.result" />
        </div>
        <RouterLink
          :to="{ name: 'replay', params: { id: props.character.id, activityId: current.id } }"
          class="mt-3 inline-block text-sm font-bold text-gold underline underline-offset-4"
        >
          Ver último combate
        </RouterLink>
      </section>

      <section aria-labelledby="activity-start">
        <h3 id="activity-start" class="text-heading">{{ current?.finishedAt ? "Reiniciar atividade" : "Iniciar atividade" }}</h3>
        <ActivityStartForm
          v-model:starting="starting"
          :character="props.character"
          :restart="Boolean(current?.finishedAt)"
          @started="focusBattlefield"
        />
      </section>
    </template>

    <AdaptiveDialog
      v-model:open="stopOpen"
      title="Parar a atividade?"
      description="O servidor liquida o período até agora e libera o personagem."
    >
      <ul class="grid list-disc gap-1.5 pl-5">
        <li>Recompensas de encontros concluídos ficam com você.</li>
        <li>Um encontro em andamento é encerrado sem recompensa.</li>
        <li>Poções reservadas e não usadas voltam ao inventário.</li>
      </ul>
      <p v-if="stopFailure" role="alert" class="mt-4 text-ember">{{ stopFailure }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary pixel-frame" @click="stopOpen = false">Continuar atividade</button>
        <button type="button" class="btn btn-danger pixel-frame" :disabled="stopping" @click="stop">
          {{ stopping ? "Parando…" : "Parar atividade" }}
        </button>
      </template>
    </AdaptiveDialog>
  </div>
</template>
