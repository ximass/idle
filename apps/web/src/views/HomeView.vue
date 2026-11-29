<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import { activityEndLabels } from "../activity";
import fieldLandscape from "../assets/combat/green-fields.png";
import ActivityStartForm from "../components/ActivityStartForm.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import ClassSigil from "../components/ClassSigil.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { locationName } from "../content/labels";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const roster = useRosterStore();
const activities = useActivitiesStore();
const ui = useUiStore();
const startOpen = ref(false);
const selectedId = ref<string | null>(null);
const selected = computed(() => selectedId.value === null ? undefined : roster.find(selectedId.value));
const restart = computed(() => selectedId.value !== null && Boolean(activities.byCharacter.get(selectedId.value)?.finishedAt));

const expeditions = computed(() => (roster.characters ?? []).map((character) => {
  const activity = activities.byCharacter.get(character.id);
  return { character, activity, active: activity?.finishedAt === null };
}));
const idleCount = computed(() => expeditions.value.filter(({ active }) => !active).length);

function openStart(id: string): void {
  selectedId.value = id;
  startOpen.value = true;
}

async function onStarted(): Promise<void> {
  const id = selectedId.value;
  startOpen.value = false;
  await nextTick();
  document.getElementById(`expedition-${id}`)?.focus();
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
      <header class="expedition-banner">
        <img :src="fieldLandscape" width="512" height="288" alt="" class="pixelated">
        <h2 id="expeditions-title">Expedições</h2>
      </header>

      <p v-if="!activities.loaded" role="status" class="mt-4 text-ash">Carregando atividades…</p>

      <template v-else>
        <ul class="divide-y divide-iron border-b border-iron">
          <li v-for="{ character, activity, active } in expeditions" :key="character.id" class="expedition-entry">
            <ClassSigil :class-id="character.classId" size="xs" />
            <div class="min-w-0">
              <h3 class="text-heading wrap-anywhere">{{ character.name }}</h3>
              <p class="status text-sm" :class="active ? 'text-moss' : 'text-ash'">
                <template v-if="active && activity">
                  <span>{{ activity.stopMs === null ? "Em expedição" : "Encerrando expedição" }}</span>
                  <span class="text-ash">{{ locationName(activity.locationId) }}</span>
                </template>
                <template v-else-if="activity">
                  {{ activity.endReason === null ? "Atividade encerrada" : activityEndLabels[activity.endReason] }}
                </template>
                <template v-else>Sem atividade</template>
              </p>
            </div>
            <RouterLink
              v-if="active"
              :id="`expedition-${character.id}`"
              :to="{ name: 'character', params: { id: character.id } }"
              class="expedition-action btn btn-secondary pixel-frame"
              :aria-label="`Ver expedição de ${character.name}`"
            >
              Ver expedição
            </RouterLink>
            <button
              v-else
              type="button"
              class="expedition-action btn btn-primary pixel-frame"
              aria-haspopup="dialog"
              :aria-label="`${activity ? 'Reiniciar' : 'Iniciar'} atividade de ${character.name}`"
              @click="openStart(character.id)"
            >
              {{ activity ? "Reiniciar atividade" : "Iniciar atividade" }}
            </button>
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
      :description="selected?.name ?? ''"
    >
      <ActivityStartForm
        v-if="startOpen && selected"
        :key="selected.id"
        :character="selected"
        :restart="restart"
        @started="onStarted"
      />
    </AdaptiveDialog>
  </div>
</template>

<style scoped>
.expedition-banner {
  position: relative;
  isolation: isolate;
  display: flex;
  min-height: clamp(8.5rem, 20vw, 16rem);
  align-items: end;
  overflow: hidden;
  padding: clamp(0.9rem, 3vw, 1.75rem);
  border-bottom: 2px solid var(--color-gold);
  background: var(--color-crypt);
}

.expedition-banner img,
.expedition-banner::after {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
}

.expedition-banner img {
  object-fit: cover;
  object-position: 50% 45%;
}

.expedition-banner::after {
  content: "";
  background: linear-gradient(0deg, rgb(15 20 15 / 0.93), rgb(15 20 15 / 0.27) 59%, transparent 86%);
}

.expedition-banner h2 {
  color: var(--color-bone);
  font-size: clamp(2.25rem, 5vw, 3.75rem);
  line-height: 1;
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
