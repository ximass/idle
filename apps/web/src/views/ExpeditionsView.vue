<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { computed, nextTick, onMounted, ref } from "vue";
import {
  activityEndLabels, activityNoun, activityPlace, activityRoute, isProfessionActivity, runningLabel, savedFormation,
} from "../activity";
import { describeError } from "../api/client";
import ActivityStartForm from "../components/ActivityStartForm.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import PixelIcon from "../components/PixelIcon.vue";
import WorldMap from "../components/WorldMap.vue";
import { characterClassName, classPresentation, isDungeon } from "../content/labels";
import LocationDialog from "../dialogs/LocationDialog.vue";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const roster = useRosterStore();
const activities = useActivitiesStore();
const ui = useUiStore();
const startOpen = ref(false);
const selectedId = ref<string | null>(null);
const selected = computed(() => selectedId.value === null ? undefined : roster.find(selectedId.value));
const restart = computed(() => {
  const previousActivity = selectedId.value === null ? undefined : activities.byCharacter.get(selectedId.value);
  return Boolean(previousActivity?.finishedAt) && !isProfessionActivity(previousActivity);
});

const expeditions = computed(() => (roster.characters ?? []).map((character) => {
  const activity = activities.byCharacter.get(character.id);
  return { character, activity, active: activity?.finishedAt === null };
}));
const idleCount = computed(() => expeditions.value.filter(({ active }) => !active).length);
const lastParty = computed(() => {
  const candidate = expeditions.value.find(({ activity }) => activity?.party)?.activity;
  return candidate && expeditions.value.every(({ activity }) => activity?.id === candidate.id) ? candidate : undefined;
});
const previous = computed(() => savedFormation(lastParty.value?.party));
const repeatDungeon = computed(() => previous.value !== undefined && isDungeon(lastParty.value?.locationId ?? null));

function openStart(id: string): void {
  selectedId.value = id;
  startOpen.value = true;
}

async function focusExpedition(id: string | null): Promise<void> {
  await nextTick();
  document.getElementById(`expedition-${id}`)?.focus();
}

async function onStarted(): Promise<void> {
  startOpen.value = false;
  await focusExpedition(selectedId.value);
}

// Mapa (D-222): localidades, encontros e chances de drop vêm da API.
const locationFailure = ref<string | null>(null);
const placeOpen = ref(false);
const placeId = ref<string | null>(null);
const present = computed(() => {
  const byLocation = new Map<string, Character[]>();
  for (const { character, activity, active } of expeditions.value) {
    if (!active || !activity?.locationId) continue;
    byLocation.set(activity.locationId, [...byLocation.get(activity.locationId) ?? [], character]);
  }
  return byLocation;
});

async function loadLocations(): Promise<void> {
  locationFailure.value = null;
  try {
    await activities.loadLocations();
  } catch (error) {
    locationFailure.value = describeError(error);
  }
}

onMounted(loadLocations);

function openPlace(id: string | null): void {
  placeId.value = id;
  placeOpen.value = true;
}
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <p v-if="roster.characters === null" role="status" class="text-ash">Carregando a equipe…</p>

    <section v-else-if="roster.characters.length === 0" class="pt-4 md:pt-10" aria-labelledby="welcome">
      <p class="text-gold"><PixelIcon name="party" :size="48" /></p>
      <h2 id="welcome" class="mt-4 text-title md:text-[2.75rem]">Sua equipe começa aqui</h2>
      <p class="mt-3 max-w-[48ch] text-lg text-ash">
        Recrute seu primeiro personagem para iniciar uma expedição.
      </p>
      <button type="button" class="btn btn-primary pixel-frame mt-6" @click="ui.openRecruit()">Recrutar personagem</button>
    </section>

    <section v-else aria-labelledby="expeditions-title">
      <WorldMap
        :locations="activities.locations ?? []"
        :present="present"
        heading-id="expeditions-title"
        @select="openPlace"
      >
        <header class="map-heading">
          <h2 id="expeditions-title">Expedições</h2>
          <p>Escolha uma localidade no mapa.</p>
        </header>
      </WorldMap>
      <div class="flex flex-wrap gap-2 border-b border-iron py-3" aria-label="Destinos do mundo">
        <RouterLink :to="{ name: 'capital' }" class="btn btn-secondary pixel-frame"><PixelIcon name="keep" /> Visitar Capital</RouterLink>
        <RouterLink :to="{ name: 'professions' }" class="btn btn-secondary pixel-frame"><PixelIcon name="pickaxe" /> Profissões</RouterLink>
      </div>
      <div v-if="locationFailure" class="mt-3 flex flex-wrap items-center gap-3">
        <p role="alert" class="text-ember">{{ locationFailure }}</p>
        <button type="button" class="btn btn-secondary pixel-frame" @click="loadLocations">Tentar de novo</button>
      </div>

      <p v-if="!activities.loaded" role="status" class="mt-4 text-ash">Carregando atividades…</p>

      <template v-else>
        <div v-if="expeditions.length === 3" class="flex flex-wrap items-center gap-2 border-b border-iron py-3">
          <button type="button" class="btn btn-secondary pixel-frame"
            :disabled="idleCount < 3" aria-haspopup="dialog" @click="openPlace(repeatDungeon ? lastParty?.locationId ?? null : null)">
            <PixelIcon name="party" />
            {{ repeatDungeon ? "Repetir dungeon" : "Entrar na dungeon" }}
          </button>
          <span v-if="idleCount < 3 && !expeditions.some(({ activity, active }) => activity?.party && active)"
            class="text-sm text-ash">A dungeon precisa de três personagens livres.</span>
        </div>
        <ul class="divide-y divide-iron border-b border-iron">
          <li v-for="{ character, activity, active } in expeditions" :key="character.id" class="expedition-entry">
            <ClassSigil :class-id="character.classId" size="xs" />
            <div class="min-w-0">
              <h3 class="text-heading wrap-anywhere">{{ classPresentation[character.classId].name }}</h3>
              <p class="status text-sm" :class="active ? 'text-moss' : 'text-ash'">
                <template v-if="active && activity">
                  <span>{{ runningLabel(activity) }}</span>
                  <span class="text-ash">{{ activityPlace(activity) }}</span>
                </template>
                <template v-else-if="activity">
                  {{ activity.endReason === null ? "Atividade encerrada" : activityEndLabels[activity.endReason] }}
                </template>
                <template v-else>Sem atividade</template>
              </p>
            </div>
            <div class="grid">
              <button
                v-if="!active"
                type="button"
                class="expedition-action btn btn-primary pixel-frame"
                aria-haspopup="dialog"
                :aria-label="`${activity && !isProfessionActivity(activity) ? 'Reiniciar' : 'Iniciar'} atividade de ${classPresentation[character.classId].name}`"
                @click="openStart(character.id)"
              >
                {{ activity?.party ? "Iniciar solo" : activity && !isProfessionActivity(activity) ? "Reiniciar atividade" : "Iniciar atividade" }}
              </button>
              <RouterLink
                v-if="activity"
                :id="active ? `expedition-${character.id}` : undefined"
                :to="activityRoute(activity, character.id)"
                class="expedition-action"
                :class="active ? 'btn btn-secondary pixel-frame' : 'inline-flex min-h-11 items-center justify-center font-bold text-gold underline underline-offset-4 hover:text-gold-bright'"
                :aria-label="`Ver ${activityNoun(activity)} de ${classPresentation[character.classId].name}`"
              >
                {{ `Ver ${activityNoun(activity)}` }}
              </RouterLink>
            </div>
          </li>
        </ul>

        <button
          v-if="idleCount > 1"
          type="button"
          class="mt-4 inline-flex min-h-11 items-center gap-2 px-1 font-bold text-gold underline underline-offset-4 hover:text-gold-bright"
          aria-haspopup="dialog"
          @click="ui.renewOpen = true"
        >
          <PixelIcon name="party" />
          Iniciar atividades livres
        </button>
      </template>
    </section>

    <AdaptiveDialog
      v-model:open="startOpen"
      :title="`${restart ? 'Reiniciar' : 'Iniciar'} atividade`"
      :description="characterClassName(selected) ?? ''"
    >
      <ActivityStartForm
        v-if="startOpen && selected"
        :key="selected.id"
        :character="selected"
        :restart="restart"
        @started="onStarted"
      />
    </AdaptiveDialog>
    <LocationDialog v-model:open="placeOpen" :location-id="placeId" :default-dungeon="placeId === null"
      :previous="previous" @started="focusExpedition" />
  </div>
</template>

<style scoped>
.map-heading {
  position: absolute;
  inset: 0 0 auto;
  padding: clamp(0.75rem, 2.5vw, 1.5rem);
  pointer-events: none;
}

.map-heading h2 {
  color: var(--color-bone);
  font-size: clamp(2rem, 5vw, 3.5rem);
  line-height: 1;
}

.map-heading p {
  margin-top: 0.25rem;
  color: var(--color-ash);
  font-size: 0.875rem;
  font-weight: 700;
}

.expedition-entry {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: clamp(0.5rem, 1.2vw, 1rem);
  padding-block: 0.875rem;
}

.status {
  display: flex;
  flex-wrap: wrap;
  column-gap: 0.625rem;
  margin-top: 0.25rem;
  line-height: 1.2;
}

@media (width < 25rem) {
  .expedition-entry h3 {
    font-size: 1.1875rem;
  }

  .expedition-action {
    padding-inline: 0.625rem;
    font-size: 0.9375rem;
  }
}
</style>
