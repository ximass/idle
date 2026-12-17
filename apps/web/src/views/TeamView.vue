<script setup lang="ts">
import { characterSlots } from "@medieval-rpg/contracts";
import { computed } from "vue";
import ActivityStatus from "../components/ActivityStatus.vue";
import HeroPortrait from "../components/HeroPortrait.vue";
import ClassArtPreview from "../components/ClassArtPreview.vue";
import PixelIcon from "../components/PixelIcon.vue";
import ResourceBar from "../components/ResourceBar.vue";
import { classPresentation } from "../content/labels";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";

const roster = useRosterStore();
const ui = useUiStore();
const entries = computed(() => characterSlots.map((slot) => ({ slot, character: roster.bySlot.get(slot) })));
</script>

<template>
  <section class="hall mx-auto max-w-5xl" aria-labelledby="heroes-title">
    <header class="mb-4 flex flex-wrap items-end justify-between gap-2">
      <div>
        <p class="eyebrow">Companhia</p>
        <h2 id="heroes-title" class="text-title">Seu grupo de aventureiros</h2>
      </div>
      <div class="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p v-if="roster.characters" class="text-sm text-ash">{{ roster.characters.length }} de {{ characterSlots.length }} vagas ocupadas</p>
        <ClassArtPreview />
      </div>
    </header>

    <p v-if="roster.characters === null" role="status" class="text-ash">Carregando a equipe…</p>
    <ul v-else class="hero-cards">
      <li v-for="{ slot, character } in entries" :key="slot" class="min-w-0">
        <RouterLink v-if="character" :to="{ name: 'character', params: { id: character.id }, query: { aba: 'equipamento' } }"
          :aria-label="`${classPresentation[character.classId].name}, nível ${character.level}`" class="hero-card pixel-frame">
          <HeroPortrait :character="character" variant="roster" aria-hidden="true" />
          <div class="hero-info">
            <p class="eyebrow">Nível {{ character.level }}</p>
            <h3 class="break-words text-heading">{{ classPresentation[character.classId].name }}</h3>
            <p class="text-xs text-ash">Arte da classe</p>
            <div class="mt-2 grid gap-2">
              <ResourceBar label="Vida" tone="hp" :value="character.resources.hp" :max="character.attributes.secondaryStats.maxHp" />
              <ResourceBar label="Mana" tone="mp" :value="character.resources.mp" :max="character.attributes.secondaryStats.maxMp" />
            </div>
            <div class="mt-3 border-t border-iron pt-2">
              <ActivityStatus :character-id="character.id" />
              <p v-if="character.attributes.availablePoints > 0" class="mt-1 text-sm font-bold text-gold">
                {{ character.attributes.availablePoints === 1 ? "1 ponto livre" : `${character.attributes.availablePoints} pontos livres` }}
              </p>
            </div>
            <span class="mt-2 inline-flex items-center gap-1 text-sm font-bold text-gold">
              Abrir ficha <PixelIcon name="back" class="rotate-180" :size="12" />
            </span>
          </div>
        </RouterLink>
        <button v-else type="button" class="vacancy" @click="ui.openRecruit(slot)">
          <PixelIcon name="plus" :size="24" />
          <span class="text-sm text-ash">Vaga {{ slot }} livre</span>
          <span class="font-bold text-parchment">Recrutar personagem</span>
        </button>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.hall { container-type: inline-size; }
.eyebrow { color: var(--color-gold); text-transform: uppercase; font-size: 0.75rem; font-weight: 800; letter-spacing: 0.1em; }
.hero-cards { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); gap: 0.75rem; }
.hero-card { display: grid; grid-template-columns: minmax(4.5rem, 28%) minmax(0, 1fr); height: 100%; --frame-fill: var(--color-crypt); }
.hero-card:hover { --frame-line: var(--color-gold); }
.hero-info { padding: 0.8rem; min-width: 0; }
.hero-card :deep(.roster .sprite) { scale: 0.68; bottom: auto; transform-origin: center; }
.vacancy { display: grid; justify-items: center; align-content: center; gap: 0.35rem; width: 100%; height: 100%; min-height: 6rem; padding: 0.9rem; border: 1px dashed var(--color-iron-strong); color: var(--color-gold); }
.vacancy:hover { border-color: var(--color-gold); background: var(--color-crypt); }

@container (width >= 25rem) {
  .hero-card { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; }
  .hero-card :deep(.roster .sprite) { scale: 1.05; bottom: 12%; transform-origin: bottom center; }
  .hero-info { border-top: 1px solid var(--color-iron); }
}
</style>
