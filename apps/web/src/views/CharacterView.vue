<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { describeError } from "../api/client";
import ActivityPanel from "../components/ActivityPanel.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import AttributesPanel from "../components/AttributesPanel.vue";
import ClassSigil from "../components/ClassSigil.vue";
import EquipmentPanel from "../components/EquipmentPanel.vue";
import PixelIcon from "../components/PixelIcon.vue";
import ResourceBar from "../components/ResourceBar.vue";
import SkillsPanel from "../components/SkillsPanel.vue";
import { classPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useRosterStore } from "../stores/roster";

const props = defineProps<{ id: string }>();
const route = useRoute();
const router = useRouter();
const roster = useRosterStore();

const tabs = [
  { id: "atividade", label: "Atividade" },
  { id: "atributos", label: "Atributos" },
  { id: "equipamento", label: "Equipamento" },
  { id: "habilidades", label: "Habilidades" },
] as const;
type TabId = (typeof tabs)[number]["id"];

const character = computed(() => roster.find(props.id));
const tab = computed<TabId>(() => tabs.find(({ id }) => id === route.query.aba)?.id ?? "atividade");

const activities = useActivitiesStore();
const inField = computed(() => tab.value === "atividade" && activities.isActive(props.id));

function selectTab(next: TabId): void {
  void router.replace({ query: next === "atividade" ? {} : { aba: next } });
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

const dismissOpen = ref(false);
const dismissing = ref(false);
const dismissFailure = ref<string | null>(null);

function openDismiss(): void {
  dismissFailure.value = null;
  dismissOpen.value = true;
}

async function dismiss(): Promise<void> {
  dismissing.value = true;
  dismissFailure.value = null;
  try {
    await roster.dismiss(props.id);
    dismissOpen.value = false;
    await router.replace({ name: "team" });
  } catch (error) {
    dismissFailure.value = describeError(error);
  } finally {
    dismissing.value = false;
  }
}
</script>

<template>
  <div class="mx-auto max-w-3xl" :class="{ expedition: inField }">
    <RouterLink :to="{ name: 'team' }" class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone">
      <PixelIcon name="back" />
      Equipe
    </RouterLink>

    <p v-if="roster.characters === null" class="mt-4 text-ash">Carregando o personagem…</p>
    <div v-else-if="character === undefined" class="mt-4">
      <h2 class="text-heading">Personagem não encontrado</h2>
      <p class="mt-2 text-ash">Ele pode ter sido dispensado. Volte à equipe para ver os personagens ativos.</p>
    </div>

    <template v-else>
      <header class="mt-3 flex items-center gap-4">
        <ClassSigil :class-id="character.classId" :size="inField ? 'sm' : 'lg'" />
        <div class="min-w-0">
          <h2 class="text-title break-words md:text-[2.5rem]">{{ character.name }}</h2>
          <p class="text-ash">
            {{ classPresentation[character.classId].name }}, nível {{ character.level }}
            <span class="whitespace-nowrap">({{ formatDecimal(character.experience) }} XP)</span>
          </p>
        </div>
      </header>

      <div class="resources mt-5 grid gap-3 sm:grid-cols-2">
        <ResourceBar label="Vida" tone="hp" :value="character.resources.hp" :max="character.attributes.secondaryStats.maxHp" />
        <ResourceBar label="Mana" tone="mp" :value="character.resources.mp" :max="character.attributes.secondaryStats.maxMp" />
      </div>

      <div role="tablist" aria-label="Seções do personagem" class="tabs mt-7 flex" @keydown="onTabKey">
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
          {{ entry.label }}
          <span v-if="entry.id === 'atributos' && character.attributes.availablePoints > 0" class="points">
            {{ character.attributes.availablePoints }}
            <span class="sr-only">{{ character.attributes.availablePoints === 1 ? "ponto livre" : "pontos livres" }}</span>
          </span>
        </button>
      </div>

      <section :id="`panel-${tab}`" role="tabpanel" :aria-labelledby="`tab-${tab}`" class="pt-5">
        <ActivityPanel v-if="tab === 'atividade'" :key="character.id" :character="character" />
        <AttributesPanel v-else-if="tab === 'atributos'" :character="character" />
        <EquipmentPanel v-else-if="tab === 'equipamento'" :character="character" />
        <SkillsPanel v-else :key="character.id" :character="character" />
      </section>

      <section class="mt-12 border-t border-iron pt-5" aria-labelledby="dismiss-title">
        <h3 id="dismiss-title" class="text-heading">Dispensar personagem</h3>
        <p class="mt-1 max-w-[60ch] text-ash">
          Libera a vaga e a classe para outro recrutamento. Os equipamentos voltam ao inventário.
        </p>
        <button type="button" class="btn btn-danger pixel-frame mt-3" @click="openDismiss">
          Dispensar {{ character.name }}
        </button>
      </section>

      <AdaptiveDialog
        v-model:open="dismissOpen"
        :title="`Dispensar ${character.name}?`"
        description="Esta ação não pode ser desfeita."
      >
        <ul class="grid list-disc gap-1.5 pl-5">
          <li>O nível e a experiência de {{ character.name }} não poderão ser recuperados.</li>
          <li>Os equipamentos voltam ao inventário da conta.</li>
          <li>Uma atividade em andamento é encerrada antes, com as recompensas já obtidas.</li>
        </ul>
        <p v-if="dismissFailure" role="alert" class="mt-4 text-ember">{{ dismissFailure }}</p>
        <template #footer>
          <button type="button" class="btn btn-secondary pixel-frame" @click="dismissOpen = false">Manter na equipe</button>
          <button type="button" class="btn btn-danger pixel-frame" :disabled="dismissing" @click="dismiss">
            {{ dismissing ? "Dispensando…" : `Dispensar ${character.name}` }}
          </button>
        </template>
      </AdaptiveDialog>
    </template>
  </div>
</template>

<style scoped>
.expedition .resources { grid-template-columns: 1fr 1fr; margin-top: .65rem; }
.expedition .tabs { margin-top: .5rem; }
.expedition header { margin-top: 0; }
.expedition h2 { font-size: clamp(1.45rem, 3vw, 2rem); line-height: 1.1; }
.expedition [role="tabpanel"] { padding-top: .75rem; }

.tabs {
  border-bottom: 1px solid var(--color-iron);
  overflow-x: auto;
  scrollbar-width: none;
}

.tab-button {
  display: inline-flex;
  min-height: 2.75rem;
  flex: 0 1 auto;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  margin-bottom: -1px;
  padding: 0 0.625rem;
  white-space: nowrap;
  border-bottom: 3px solid transparent;
  color: var(--color-ash);
  font-weight: 700;
}

@media (width < 28rem) {
  .tab-button {
    flex: 1 1 auto;
    gap: 0.125rem;
    padding: 0 0.0625rem;
    font-size: 0.875rem;
  }

  .tab-button .points {
    min-width: 1rem;
    height: 1rem;
    padding-inline: 0.125rem;
    font-size: 0.75rem;
  }
}

.tab-button:hover {
  color: var(--color-bone);
}

.tab-button[aria-selected="true"] {
  border-bottom-color: var(--color-gold);
  color: var(--color-parchment);
}

.points {
  display: inline-grid;
  min-width: 1.375rem;
  height: 1.375rem;
  place-items: center;
  padding-inline: 0.25rem;
  background: var(--color-gold);
  color: var(--color-ink);
  font-size: 0.8125rem;
}
</style>
