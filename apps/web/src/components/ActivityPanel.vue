<script setup lang="ts">
import type { Activity, Character } from "@medieval-rpg/contracts";
import { computed, nextTick, ref, watch } from "vue";
import { useRoute } from "vue-router";
import { activityEndLabels, activityPlace, battlefieldHash, isProfessionActivity, positionLabels, savedFormation } from "../activity";
import { describeError } from "../api/client";
import { characterClassName, classPresentation, isDungeon, locationName } from "../content/labels";
import LocationDialog from "../dialogs/LocationDialog.vue";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import ActivityResultList from "./ActivityResultList.vue";
import ActivityStartForm from "./ActivityStartForm.vue";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import LiveCombat from "./LiveCombat.vue";
import ProfessionActivityPanel from "./ProfessionActivityPanel.vue";

const props = defineProps<{ current: Activity | null; character?: Character }>();
const route = useRoute();
const activities = useActivitiesStore();
const roster = useRosterStore();

const party = computed(() => props.current?.party);
const previous = computed(() => savedFormation(party.value));
const dungeon = computed(() => isDungeon(props.current?.locationId ?? null));
const profession = computed(() => isProfessionActivity(props.current));
const activeLabel = computed(() => dungeon.value ? "Na dungeon" : "Em expedição");
const replayRoute = computed(() => dungeon.value
  ? { name: "dungeon-replay", params: { activityId: props.current?.id } }
  : { name: "replay", params: { id: props.character?.id, activityId: props.current?.id } });
const trioOpen = ref(false);
const trioAvailable = computed(() => roster.characters?.length === 3 && roster.characters.every(({ id }) => !activities.isActive(id)));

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

watch([battlefield, () => route.hash, trioOpen], async ([field, hash, dialogOpen]) => {
  if (!field || hash !== battlefieldHash || dialogOpen) return;
  await nextTick();
  if (field !== battlefield.value || route.hash !== battlefieldHash) return;
  if (dungeon.value) await focusBattlefield();
  else field.scrollIntoView({ block: "start" });
  field.focus({ preventScroll: true });
}, { flush: "post" });

const stopOpen = ref(false);
const stopping = ref(false);
const stopFailure = ref<string | null>(null);

async function stop(): Promise<void> {
  if (props.current === null) return;
  stopping.value = true;
  stopFailure.value = null;
  try {
    await activities.stop(props.current.id);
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
    <ProfessionActivityPanel v-if="profession && character && current && current.finishedAt === null" :character="character" />

    <section v-else-if="!starting && current && current.finishedAt === null" id="campo-de-batalha" ref="battlefield" tabindex="-1"
      class="scroll-mt-16 md:scroll-mt-20" :class="{ 'dungeon-battlefield': dungeon }" aria-labelledby="activity-current">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4">
        <component :is="dungeon ? 'h2' : 'h3'" id="activity-current" :class="dungeon ? 'text-title' : 'text-heading'">
          {{ locationName(current.locationId) }}
        </component>
        <p class="text-ash">{{ current.stopMs === null ? activeLabel : "Encerrando atividade" }}</p>
      </div>
      <ul v-if="party" :class="dungeon ? 'dungeon-formation mt-3 border-y border-iron py-2.5' : 'mt-2 flex flex-wrap gap-x-4 gap-y-1'"
        class="text-sm" aria-label="Formação do trio">
        <li v-for="{ characterId, position } in party" :key="characterId" class="wrap-anywhere">
          <span class="text-ash">{{ positionLabels[position] }}</span>
          <strong :class="dungeon ? 'text-parchment' : 'ml-1'">{{ characterClassName(roster.find(characterId)) ?? "Personagem" }}</strong>
        </li>
      </ul>
      <LiveCombat v-if="current.stopMs === null" :key="current.id"
        :activity-id="current.id" :character="character" :party="party" :location-id="current.locationId" @finished="refreshFinished" />
      <p class="mt-2 text-sm text-ash">
        Iniciada em {{ clock(current.startedAt) }}.
        <template v-if="party && current.expiresAt"> Limite em {{ clock(current.expiresAt) }}.</template>
      </p>

      <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
      <component :is="dungeon ? 'h3' : 'h4'" class="mt-5 font-bold text-ash">{{ party ? "Resultado do trio" : "Resultado confirmado até agora" }}</component>
      <div class="mt-2">
        <p v-if="dungeon" class="mb-2 text-sm text-ash">Ouro e itens vão para a conta. A dungeon não concede experiência.</p>
        <p v-else-if="party && character" class="mb-2 text-sm text-ash">Ouro e itens são compartilhados. A experiência exibida é de {{ classPresentation[character.classId].name }}.</p>
        <ActivityResultList :result="current.result" :dungeon="dungeon" />
      </div>

      <div class="mt-5 flex flex-wrap gap-3">
        <RouterLink
          :to="replayRoute"
          class="btn btn-secondary pixel-frame"
        >
          Ver último combate
        </RouterLink>
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="activities.syncing" @click="activities.sync()">
          {{ activities.syncing ? "Sincronizando…" : "Sincronizar" }}
        </button>
        <button type="button" class="btn btn-danger pixel-frame" @click="stopOpen = true">Parar atividade</button>
      </div>
      <p class="mt-3 text-sm text-ash">
        {{ party ? "Uma mudança de build PvE em qualquer integrante encerra a atividade do trio." : "Trocar equipamento ou aplicar pontos também encerra a atividade." }}
      </p>
    </section>

    <template v-else>
      <section v-if="current?.finishedAt" aria-labelledby="activity-last">
        <component :is="dungeon ? 'h2' : 'h3'" id="activity-last" :class="dungeon ? 'text-title' : 'text-heading'">
          {{ dungeon ? locationName(current.locationId) : "Última atividade" }}
        </component>
        <p class="mt-1 text-ash"><template v-if="!dungeon">{{ activityPlace(current) }}, </template>{{ dungeon ? "Encerrada" : "encerrada" }} em {{ clock(new Date(Date.parse(current.startedAt) + current.processedMs).toISOString()) }}.</p>
        <p v-if="current.endReason" class="mt-1 font-bold text-bone">{{ activityEndLabels[current.endReason] }}</p>
        <div class="mt-3">
          <ActivityResultList :result="current.result" :dungeon="dungeon" />
        </div>
        <RouterLink
          v-if="!profession"
          :to="replayRoute"
          class="mt-3 inline-block text-sm font-bold text-gold underline underline-offset-4"
        >
          Ver último combate
        </RouterLink>
        <RouterLink
          v-else
          :to="{ name: 'professions', query: { personagem: current.characterId } }"
          class="mt-3 inline-block text-sm font-bold text-gold underline underline-offset-4"
        >
          Abrir profissões
        </RouterLink>
      </section>

      <button v-if="party && trioAvailable" class="btn btn-secondary pixel-frame justify-self-start" type="button"
        aria-haspopup="dialog" @click="trioOpen = true">{{ dungeon ? "Repetir dungeon" : "Entrar na dungeon" }}</button>

      <section v-if="character" aria-labelledby="activity-start">
        <h3 id="activity-start" class="text-heading">{{ party ? "Expedição solo" : current?.finishedAt && !profession ? "Reiniciar atividade" : "Iniciar atividade" }}</h3>
        <ActivityStartForm
          v-model:starting="starting"
          :character="character"
          :restart="Boolean(current?.finishedAt && !party && !profession)"
          @started="focusBattlefield"
        />
      </section>
    </template>

    <LocationDialog v-model:open="trioOpen" :location-id="dungeon ? current?.locationId ?? null : null"
      default-dungeon :previous="previous" />
    <AdaptiveDialog
      v-model:open="stopOpen"
      title="Parar a atividade?"
      :description="party ? 'O servidor liquida o período até agora e libera os três integrantes.' : 'O servidor liquida o período até agora e libera o personagem.'"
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

<style scoped>
.dungeon-battlefield { container-type: inline-size; }
.dungeon-formation { display: grid; gap: .375rem 1rem; }
.dungeon-formation li { display: grid; grid-template-columns: 8rem minmax(0, 1fr); column-gap: .5rem; }

@container (min-width: 27rem) {
  .dungeon-formation { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .dungeon-formation li { grid-template-columns: minmax(0, 1fr); }
}
</style>
