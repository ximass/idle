<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import { describeError } from "../api/client";
import ActivityStatus from "../components/ActivityStatus.vue";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import AttributesPanel from "../components/AttributesPanel.vue";
import CharacterOverview from "../components/CharacterOverview.vue";
import EquipmentPanel from "../components/EquipmentPanel.vue";
import HeroPortrait from "../components/HeroPortrait.vue";
import PixelIcon from "../components/PixelIcon.vue";
import ProfessionsPanel from "../components/ProfessionsPanel.vue";
import SkillsPanel from "../components/SkillsPanel.vue";
import { classPresentation } from "../content/labels";
import { useRosterStore } from "../stores/roster";

const props = defineProps<{ id: string }>();
const route = useRoute();
const router = useRouter();
const roster = useRosterStore();

const tabs = [
  { id: "resumo", label: "Resumo" },
  { id: "equipamento", label: "Equipamento" },
  { id: "atributos", label: "Atributos" },
  { id: "habilidades", label: "Habilidades" },
  { id: "profissoes", label: "Profissões" },
] as const;
type TabId = (typeof tabs)[number]["id"];

const character = computed(() => roster.find(props.id));
const companions = computed(() => (roster.characters ?? []).filter(member => member.id !== props.id));
const tab = computed<TabId>(() => tabs.find(({ id }) => id === route.query.aba)?.id ?? "atributos");

function selectTab(next: TabId): void {
  void router.replace({ query: next === "atributos" ? {} : { aba: next } });
}

// Setas trocam de aba, conforme o padrão de tablist da WAI-ARIA.
function onTabKey(event: KeyboardEvent): void {
  if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
  event.preventDefault();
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
  <div class="character-book mx-auto max-w-4xl">
    <RouterLink :to="{ name: 'team' }" class="inline-flex min-h-11 items-center gap-1 font-bold text-ash hover:text-bone">
      <PixelIcon name="back" />
      Heróis
    </RouterLink>

    <p v-if="roster.characters === null" class="mt-4 text-ash">Carregando o personagem…</p>
    <div v-else-if="character === undefined" class="mt-4">
      <h2 class="text-heading">Personagem não encontrado</h2>
      <p class="mt-2 text-ash">Ele pode ter sido dispensado. Volte a Heróis para ver os personagens ativos.</p>
    </div>

    <template v-else>
      <h2 class="character-name text-heading">{{ classPresentation[character.classId].name }} <small>Nível {{ character.level }}</small></h2>
      <nav v-if="companions.length" aria-label="Trocar personagem" class="companion-switch">
        <RouterLink v-for="member in companions" :key="member.id" replace
          :to="{ name: 'character', params: { id: member.id }, query: { aba: tab } }"
          :aria-label="`Ver ${classPresentation[member.classId].name} nesta aba`">
          {{ classPresentation[member.classId].name }} ›
        </RouterLink>
      </nav>
      <div role="tablist" aria-label="Seções do personagem" class="tabs mt-4 flex" @keydown="onTabKey">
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

      <section :id="`panel-${tab}`" :key="character.id" role="tabpanel" :aria-labelledby="`tab-${tab}`" class="pt-2">
      <div v-if="tab === 'resumo'" class="hero-header with-portrait pixel-frame">
        <HeroPortrait :character="character" />
        <div class="hero-summary">
          <CharacterOverview :character="character" compact />
          <div class="mt-3 border-t border-iron pt-2">
            <ActivityStatus :character-id="character.id" />
          </div>
        </div>
      </div>

        <AttributesPanel v-else-if="tab === 'atributos'" :character="character" />
        <EquipmentPanel v-else-if="tab === 'equipamento'" :character="character" />
        <SkillsPanel v-else-if="tab === 'habilidades'" :key="character.id" :character="character" />
        <ProfessionsPanel v-else :key="character.id" :character="character" />
      </section>

      <section v-if="tab === 'resumo'" class="mt-3 border-t border-iron pt-2" aria-labelledby="dismiss-title">
        <h3 id="dismiss-title" class="text-heading">Dispensar personagem</h3>
        <p class="mt-1 max-w-[60ch] text-ash">
          Libera a vaga e a classe para outro recrutamento. Os equipamentos voltam ao inventário.
        </p>
        <button type="button" class="btn btn-danger pixel-frame mt-3" @click="openDismiss">
          Dispensar {{ classPresentation[character.classId].name }}
        </button>
      </section>

      <AdaptiveDialog
        v-model:open="dismissOpen"
        :title="`Dispensar ${classPresentation[character.classId].name}?`"
        description="Esta ação não pode ser desfeita."
      >
        <ul class="grid list-disc gap-1.5 pl-5">
          <li>O nível e a experiência de {{ classPresentation[character.classId].name }} não poderão ser recuperados.</li>
          <li>Os equipamentos voltam ao inventário da conta.</li>
          <li>Uma expedição, dungeon ou fabricação em andamento é encerrada antes, com as recompensas já obtidas.</li>
          <li>Uma coleta em andamento precisa ser encerrada antes: só depois do fim do ciclo atual é possível dispensar.</li>
        </ul>
        <p v-if="dismissFailure" role="alert" class="mt-4 text-ember">{{ dismissFailure }}</p>
        <template #footer>
          <button type="button" class="btn btn-secondary pixel-frame" @click="dismissOpen = false">Manter na equipe</button>
          <button type="button" class="btn btn-danger pixel-frame" :disabled="dismissing" @click="dismiss">
            {{ dismissing ? "Dispensando…" : `Dispensar ${classPresentation[character.classId].name}` }}
          </button>
        </template>
      </AdaptiveDialog>
    </template>
  </div>
</template>

<style scoped>
.hero-header {
  --frame-fill: linear-gradient(105deg, #312b21, var(--color-crypt) 70%);
  display: grid;
  align-items: center;
  min-width: 0;
}

.hero-header.with-portrait { grid-template-columns: minmax(5.5rem, 25%) minmax(0, 1fr); }
.hero-summary { min-width: 0; padding: 0.75rem; }
.hero-header :deep(.profile) { align-self: stretch; }

@media (width < 24rem) {
  .with-portrait .hero-summary :deep(.grid-cols-2) { grid-template-columns: minmax(0, 1fr); }
  .with-portrait .hero-summary :deep(header > div:first-child) { display: none; }
}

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

.character-name { display: inline-flex; align-items: baseline; gap:.5rem; margin-inline-start:1rem; }
.character-name small { font: 400 .9rem var(--font-sans); color:var(--color-ash); }
.character-book .tabs { margin-top:.25rem; flex-wrap:wrap; overflow:visible; }
@media(width < 28rem) { .character-book .tab-button { min-height:2.4rem; } }
.companion-switch { display:inline-flex; vertical-align:middle; flex-wrap:wrap; gap:.25rem; margin-left:.5rem; }
.companion-switch a { min-height:2rem; display:inline-flex; align-items:center; padding:0 .35rem; font-size:.875rem; color:var(--color-gold); border-bottom:1px solid var(--color-iron); }
.companion-switch a:hover,.companion-switch a:focus-visible { border-color:var(--color-gold); }
@media (width <= 24rem) {
  .character-book > a:first-child { min-height:2.25rem; }
  .character-name { margin-inline-start:.3rem; }
  .character-book .companion-switch { margin-left:.25rem; }
  .character-book .tab-button { padding-inline:.3rem; min-height:2rem; }
}
</style>
