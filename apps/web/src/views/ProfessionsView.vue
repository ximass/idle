<script setup lang="ts">
import type { CraftingQueueEntry } from "@medieval-rpg/contracts";
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import { activityCategory, activityPlace, isProfessionActivity, runningLabel } from "../activity";
import { describeError } from "../api/client";
import CraftingSection from "../components/CraftingSection.vue";
import GatheringSection from "../components/GatheringSection.vue";
import PixelIcon from "../components/PixelIcon.vue";
import ProfessionActivityPanel from "../components/ProfessionActivityPanel.vue";
import ProfessionLevels from "../components/ProfessionLevels.vue";
import { classPresentation } from "../content/labels";
import { useActivitiesStore } from "../stores/activities";
import { useProfessionsStore } from "../stores/professions";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const roster = useRosterStore();
const activities = useActivitiesStore();
const professions = useProfessionsStore();
const ui = useUiStore();
const route = useRoute();
const router = useRouter();

const tabs = [
  { id: "coleta", label: "Coleta" },
  { id: "fabricacao", label: "Fabricação" },
] as const;
type TabId = (typeof tabs)[number]["id"];

const characters = computed(() => roster.characters ?? []);
const selectedId = computed(() => {
  const requested = typeof route.query.personagem === "string" ? route.query.personagem : undefined;
  return characters.value.find(({ id }) => id === requested)?.id ?? characters.value[0]?.id ?? null;
});
const selected = computed(() => selectedId.value === null ? undefined : roster.find(selectedId.value));
const chosen = computed({
  get: () => selectedId.value ?? "",
  set: (id: string) => void router.replace({ query: { ...route.query, personagem: id } }),
});
const chooserOptions = computed(() => characters.value.map(({ id, classId }) => ({ id, label: classPresentation[classId].name })));

const tab = computed<TabId>(() => tabs.find(({ id }) => id === route.query.aba)?.id ?? "coleta");
function selectTab(next: TabId): void {
  void router.replace({ query: { ...route.query, aba: next === "coleta" ? undefined : next } });
}

// Setas trocam de aba, conforme o padrão de tablist da WAI-ARIA.
function onTabKey(event: KeyboardEvent): void {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  const index = tabs.findIndex((entry) => entry.id === tab.value);
  const next = tabs[(index + (event.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
  if (next === undefined) return;
  selectTab(next.id);
  document.getElementById(`tab-${next.id}`)?.focus();
}

const current = computed(() => selectedId.value === null ? null : activities.byCharacter.get(selectedId.value) ?? null);
const busy = computed(() => current.value !== null && current.value.finishedAt === null);
const busyWithProfession = computed(() => busy.value && isProfessionActivity(current.value));
const lastWasProfession = computed(() => current.value !== null && current.value.finishedAt !== null && isProfessionActivity(current.value));
const statusText = computed(() => {
  const activity = current.value;
  if (activity === null || activity.finishedAt !== null) return "Livre";
  return `${runningLabel(activity)}: ${activityPlace(activity)}`;
});
const busyCategory = computed(() => current.value === null ? null : activityCategory(current.value));

// A fila é do personagem escolhido; trocar de personagem descarta o rascunho.
const chapter = ref<"catalog" | "levels" | "party" | "report">("catalog");
const queue = ref<CraftingQueueEntry[]>([]);
watch(current, (next, previous) => {
  if (next && previous?.id === next.id && previous.finishedAt === null && next.finishedAt !== null && isProfessionActivity(next)) chapter.value = "report";
});
watch(selectedId, () => {
  queue.value = [];
  chapter.value = "catalog";
});

const catalogFailure = ref<string | null>(null);
async function loadCatalog(): Promise<void> {
  catalogFailure.value = null;
  try {
    await professions.loadCatalog();
  } catch (error) {
    catalogFailure.value = describeError(error);
  }
}
onMounted(loadCatalog);
// Receitas aprendidas chegam nas liquidações; o catálogo é relido quando uma atividade informa novas receitas.
const learnedStamp = computed(() => [...activities.byCharacter.values()]
  .map(({ id, result }) => `${id}:${result.profession?.learnedRecipes.length ?? 0}`).join());
watch(learnedStamp, loadCatalog);

async function focusActivity(): Promise<void> {
  await nextTick();
  document.getElementById("profession-activity")?.focus();
}

// Iniciar uma coleta ou fila troca as seções pelo painel da atividade: o componente que emitiria o evento já foi
// desmontado, então a vista observa a nova atividade confirmada e leva o foco ao seu título.
watch(
  () => [selectedId.value, current.value?.id, busyWithProfession.value, activities.loaded] as const,
  ([id, activityId, open, loaded], [previousId, previousActivityId, , previousLoaded]) => {
    if (open && loaded && previousLoaded && id === previousId && activityId !== previousActivityId) void focusActivity();
  },
);
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <p v-if="roster.characters === null" role="status" class="text-ash">Carregando a equipe…</p>

    <section v-else-if="characters.length === 0" class="pt-4 md:pt-10" aria-labelledby="professions-welcome">
      <p class="text-gold"><PixelIcon name="pickaxe" :size="48" /></p>
      <h2 id="professions-welcome" class="mt-4 text-title md:text-[2.75rem]">Profissões esperam sua equipe</h2>
      <p class="mt-3 max-w-[48ch] text-lg text-ash">Recrute um personagem para coletar materiais e fabricar equipamentos.</p>
      <button type="button" class="btn btn-primary pixel-frame mt-6" @click="ui.openRecruit()">Recrutar personagem</button>
    </section>

    <template v-else>
      <div v-if="selected" class="profession-tools">
        <label><span class="sr-only">Personagem</span>
          <select v-model="chosen" class="field"><option v-for="hero in chooserOptions" :key="hero.id" :value="hero.id">{{ hero.label }}</option></select>
        </label>
        <label v-if="!busy"><span class="sr-only">Seção de profissões</span>
          <select v-model="chapter" class="field">
            <option value="catalog">Atividades</option><option value="levels">Níveis</option>
            <option value="party">Sobre as profissões</option><option v-if="lastWasProfession" value="report">Último resultado</option>
          </select>
        </label>
      </div>

      <p v-if="catalogFailure" role="alert" class="mt-3 flex flex-wrap items-center gap-3 text-ember">
        {{ catalogFailure }}
        <button type="button" class="btn btn-secondary pixel-frame" @click="loadCatalog">Tentar de novo</button>
      </p>
      <p v-if="!activities.loaded" role="status" class="mt-4 text-ash">Carregando atividades…</p>

      <template v-else-if="selected">
        <div v-if="busy && !busyWithProfession" class="notice mt-5">
          <p class="font-bold text-parchment">
            {{ classPresentation[selected.classId].name }} está {{ busyCategory === "dungeon" ? "na dungeon" : "em expedição" }}.
          </p>
          <p class="mt-1 text-sm">Encerre a atividade atual para coletar ou fabricar: cada personagem tem uma atividade produtiva por vez.</p>
          <RouterLink :to="{ name: 'expedition', params: { id: selected.id } }" class="mt-2 inline-flex min-h-11 items-center font-bold text-gold underline underline-offset-4 hover:text-gold-bright">
            Ver a atividade de {{ classPresentation[selected.classId].name }}
          </RouterLink>
        </div>

        <div v-else-if="busyWithProfession" class="mt-2">
          <ProfessionActivityPanel :key="`${selected.id}:${current?.id}`" :character="selected" />
        </div>

        <template v-else>
          <div v-if="lastWasProfession && chapter === 'report'" class="mt-2">
            <ProfessionActivityPanel :key="`${selected.id}:${current?.id}`" :character="selected" />
          </div>

          <section v-if="chapter === 'party'" class="mt-3"><h2 class="text-heading">{{ classPresentation[selected.classId].name }}</h2><p>Nível {{ selected.level }} · {{ statusText }}</p>
            <p class="mt-2 text-ash">Coleta e fabricação ocupam o personagem como uma expedição: uma atividade produtiva por vez, por até 12 horas. O nível de cada profissão é individual; as receitas aprendidas são da conta. Na coleta, cada ciclo completo rende produtos e experiência, mesmo offline. Você pode pedir para parar ao fim do ciclo atual.</p></section>
          <div v-if="chapter === 'catalog' || chapter === 'levels'" role="tablist" aria-label="Tipo de atividade de profissão" class="tabs mt-2 flex" @keydown="onTabKey">
            <button
              v-for="entry in tabs"
              :id="`tab-${entry.id}`"
              :key="entry.id"
              type="button"
              role="tab"
              class="tab-button"
              :aria-selected="tab === entry.id"
              :aria-controls="`panel-${entry.id}`"
              :tabindex="tab === entry.id ? 0 : -1"
              @click="selectTab(entry.id)"
            >
              <PixelIcon :name="entry.id === 'coleta' ? 'pickaxe' : 'anvil'" />
              {{ entry.label }}
            </button>
          </div>

          <section v-if="chapter === 'catalog' || chapter === 'levels'" :id="`panel-${tab}`" role="tabpanel" :aria-labelledby="`tab-${tab}`" class="pt-2">
            <h3 v-if="chapter === 'levels'" class="text-heading">{{ tab === "coleta" ? "Níveis de coleta" : "Níveis de fabricação" }}</h3>
            <div v-show="chapter === 'levels'" class="mt-2">
              <ProfessionLevels :character-id="selected.id" :kind="tab === 'coleta' ? 'gathering' : 'crafting'" />
            </div>
            <div v-show="chapter === 'catalog'">
              <GatheringSection v-if="tab === 'coleta'" :key="selected.id" :character="selected" />
              <CraftingSection v-else :key="selected.id" v-model:queue="queue" :character="selected" />
            </div>
          </section>
        </template>
      </template>
    </template>
  </div>
</template>

<style scoped>
.notice {
  padding: 0.875rem;
  border-left: 3px solid var(--color-gold);
  background: var(--color-slate);
  color: var(--color-bone);
}

.tabs {
  border-bottom: 1px solid var(--color-iron);
  overflow-x: auto;
  scrollbar-width: none;
}

.tab-button {
  display: inline-flex;
  min-height: 2.75rem;
  flex: 1 1 auto;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  margin-bottom: -1px;
  padding: 0 0.875rem;
  white-space: nowrap;
  border-bottom: 3px solid transparent;
  color: var(--color-ash);
  font-weight: 700;
}

@media (width >= 48rem) {
  .tab-button {
    flex: 0 1 auto;
  }
}

.tab-button:hover {
  color: var(--color-bone);
}

.tab-button[aria-selected="true"] {
  border-bottom-color: var(--color-gold);
  color: var(--color-parchment);
}
.profession-tools { display:grid; grid-template-columns: minmax(0,1fr) minmax(0,1fr); gap:.45rem; }
</style>
