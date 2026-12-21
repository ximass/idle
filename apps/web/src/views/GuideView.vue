<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import PixelIcon from "../components/PixelIcon.vue";
import { guideTopics, searchGuide } from "../content/guide";

const query = ref("");
const searchInput = ref<HTMLInputElement | null>(null);
const topics = computed(() => searchGuide(query.value));
const searching = computed(() => topics.value !== guideTopics);

const route = useRoute();
const router = useRouter();
function jump(event: Event): void {
  const id = (event.target as HTMLSelectElement).value;
  if (id && route.hash !== "#" + id) void router.push({ name: "guide", hash: "#" + id });
  else if (id) document.getElementById(id)?.focus();
}
function backToIndex(): void {
  searchInput.value?.focus({ preventScroll: true });
  searchInput.value?.closest("[data-panel-scroll]")?.scrollTo({top: 0});
}
function clearSearch(): void {
  query.value = "";
  searchInput.value?.focus();
}
</script>

<template>
  <div class="guide">
    <div class="guide-layout">
      <aside class="guide-tools">
          <div role="search" aria-label="Guia do jogo" class="guide-search">
            <label for="guide-search" class="block font-bold text-parchment">Buscar no guia</label>
            <div class="search-row">
              <input
                id="guide-search"
                ref="searchInput"
                v-model="query"
                type="search"
                class="field min-w-0"
                placeholder="Poções, dungeon ou Elo"
              />
              <button v-if="query" type="button" class="btn btn-secondary pixel-frame" @click="clearSearch">
                Limpar
              </button>
            </div>
            <p class="mt-2 text-sm text-ash" role="status">
              <template v-if="searching">
                {{ topics.length === 0 ? "Nenhuma seção encontrada." : topics.length === 1 ? "1 seção encontrada." : `${topics.length} seções encontradas.` }}
              </template>
            </p>
          </div>

        <nav v-if="topics.length" class="guide-index" aria-labelledby="guide-index-title">
          <h2 id="guide-index-title">{{ searching ? "Resultados" : "Neste guia" }}</h2>
          <select class="field guide-jump" aria-labelledby="guide-index-title" :value="topics.find(t => '#' + t.id === route.hash)?.id ?? ''" @change="jump">
            <option disabled value="">Ir para uma seção</option>
            <option v-for="topic in topics" :key="topic.id" :value="topic.id">{{ topic.title }}</option>
          </select>
          <ul>
            <li v-for="topic in topics" :key="topic.id">
              <RouterLink
                :to="{ name: 'guide', hash: `#${topic.id}` }"
                :aria-current="$route.hash === `#${topic.id}` ? 'location' : undefined"
              >
                {{ topic.title }}
              </RouterLink>
            </li>
          </ul>
        </nav>

      </aside>
      <div v-if="topics.length" class="guide-document">
        <section
          v-for="topic in topics"
          :id="topic.id"
          :key="topic.id"
          class="guide-topic"
          :aria-labelledby="`titulo-${topic.id}`"
          tabindex="-1"
        >
          <h2 :id="`titulo-${topic.id}`">
            <PixelIcon :name="topic.icon" :size="24" class="shrink-0 text-gold" />
            {{ topic.title }}
          </h2>
          <p v-for="paragraph in topic.paragraphs" :key="paragraph">{{ paragraph }}</p>
          <RouterLink v-if="topic.link" :to="{ name: topic.link.name }" class="guide-action">
            {{ topic.link.label }}
          </RouterLink>
          <button type="button" class="guide-return" @click="backToIndex">Voltar ao índice ↑</button>
        </section>
      </div>
    <p v-else class="border-t border-iron py-4 text-bone">
      Tente outro termo ou limpe a busca para voltar ao índice.
    </p>
    </div>
  </div>
</template>

<style scoped>
.guide {
  container-type: inline-size;
  max-width: 66rem;
  margin-inline: auto;
}

.guide-search {
  max-width: 34rem;
  margin-bottom: 1.25rem;
}

.search-row {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.375rem;
}

.search-row input::-webkit-search-cancel-button {
  appearance: none;
}

.guide-layout {
  display: grid;
  align-items: start;
  gap: 1.5rem;
}

.guide-index {
  padding: 0.75rem 0.875rem 0.625rem;
  border-top: 2px solid var(--color-gold);
  background: var(--color-crypt);
}

.guide-index h2 {
  margin-left: 0.5rem;
  font-size: 1.25rem;
}

.guide-index ul {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 0.375rem;
  margin-top: 0.25rem;
}

.guide-index a {
  display: flex;
  min-height: 2.75rem;
  align-items: center;
  padding: 0.25rem 0.5rem;
  border-left: 2px solid transparent;
  color: var(--color-bone);
  font-weight: 700;
  line-height: 1.15;
}

.guide-index a:hover,
.guide-index a[aria-current="location"] {
  color: var(--color-gold-bright);
  background: var(--color-slate);
}

.guide-index a[aria-current="location"] {
  border-left-color: var(--color-gold);
}

.guide-topic {
  min-width: 0;
  padding-block: 1.25rem;
  border-top: 1px solid var(--color-iron);
}

.guide-topic:target {
  border-top-color: var(--color-gold);
}

.guide-topic h2 {
  display: flex;
  align-items: baseline;
  gap: 0.625rem;
  font-size: clamp(1.5rem, 5cqi, 1.875rem);
  line-height: 1.1;
}

.guide-topic h2 svg {
  align-self: center;
}

.guide-topic p {
  max-width: 63ch;
  margin-top: 0.625rem;
  font-size: 1.0625rem;
  line-height: 1.55;
}

.guide-action {
  display: inline-flex;
  min-height: 2.75rem;
  align-items: center;
  margin-top: 0.25rem;
  color: var(--color-gold-bright);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}

.guide { max-width: 76rem; }
.guide-layout { gap: 1rem; }
.guide-tools { min-width: 0; }
.guide-search { margin-bottom: .5rem; }
.guide-search [role=status]:empty { display: none; }
.guide-index { padding: .375rem 0; border: 0; background: transparent; }
.guide-index h2 { margin-left: 0; font-size: 1rem; }
.guide-index ul { display: none; }
.guide-jump { margin-top: .25rem; }
.guide-topic { padding-block: 1rem 1.5rem; }
.guide-topic h2 { color: var(--color-parchment); }
.guide-topic p { overflow-wrap: anywhere; }
@container (max-width: 41.999rem) {
  .guide-tools { display: contents; }
  .guide-layout { gap: .35rem; }
  .guide-search { margin-bottom: 0; }
  .guide-index { position: sticky; z-index: 1; top: 0; display: flex; gap: .5rem; align-items: center; padding: .3rem 0; background: var(--color-crypt); border-block-end: 1px solid var(--color-iron); }
  .guide-index h2 { flex: none; margin: 0; font-size: .875rem; }
  .guide-jump { flex: 1; width: 0; min-width: 0; margin: 0; }
  .guide-topic { scroll-margin-top: 3.5rem; }
}
.guide-return { display: block; min-height: 2.75rem; color: var(--color-ash); text-decoration: underline; }
@container (min-width: 42rem) {
  .guide-return { display: none; }
  .guide-layout { grid-template-columns: clamp(12rem, 24cqi, 17rem) minmax(0,1fr); gap: clamp(1.5rem, 4cqi, 3rem); }
  .guide-tools { position: sticky; top: 0; max-height: calc(100dvh - 15rem); overflow-y: auto; overscroll-behavior: contain; padding: .75rem; background: var(--color-crypt); border-top: 2px solid var(--color-gold); }
  .guide-index ul { display: grid; grid-template-columns: 1fr; }
  .guide-jump { display: none; }
  .guide-index a { min-height: 2rem; font-size: .95rem; }
  .guide-topic { padding-inline: clamp(.5rem, 2cqi, 1.75rem); }
}
</style>
