<script setup lang="ts">
import { type ArenaDivisionId, type ArenaRanking, arenaRanking } from "@medieval-rpg/contracts";
import { computed, onMounted, ref, shallowRef } from "vue";
import { describeError, request } from "../api/client";
import ArenaChapters from "../components/ArenaChapters.vue";
import ItemPagination from "../components/ItemPagination.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { classPresentation } from "../content/labels";
import { useSessionStore } from "../stores/session";

const chapter = ref<"board" | "you" | "divisions">("board");
const sections = [{value:"board",label:"Geral"},{value:"you",label:"Você"},{value:"divisions",label:"Emblemas"}] as const;
const rowPage = ref(1);
const divisionPage = ref(1);
const session = useSessionStore();
const ranking = shallowRef<ArenaRanking | null>(null);
const loading = ref(true);
const failure = ref("");
let requestedPage = 1;
const number = new Intl.NumberFormat("pt-BR");
const viewer = computed(() => ranking.value?.viewer);
const highestIndex = computed(() => ranking.value?.divisions.findIndex(({ id }) => id === viewer.value?.highestDivisionId) ?? -1);
const rows = computed(() => ranking.value?.entries.slice((rowPage.value - 1) * 2, rowPage.value * 2) ?? []);
const rowPages = computed(() => Math.max(1, Math.ceil((ranking.value?.entries.length ?? 0) / 2)));
const highest = computed(() => ranking.value?.divisions[highestIndex.value]);

function divisionName(id: ArenaDivisionId | null): string {
  return ranking.value?.divisions.find((division) => division.id === id)?.name ?? "Em qualificação";
}

async function load(page = requestedPage, last = false) {
  requestedPage = page;
  loading.value = true;
  failure.value = "";
  try {
    ranking.value = await request(`/arena/ranked/ranking?page=${page}`, arenaRanking, { token: session.token });
    rowPage.value = last ? rowPages.value : 1;
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    loading.value = false;
  }
}

onMounted(() => { void load(); });
</script>

<template>
  <div class="ranking-page mx-auto max-w-5xl">
    <RouterLink :to="{ name: 'arena' }" class="inline-flex min-h-11 items-center gap-2 font-bold text-gold hover:text-gold-bright">
      <PixelIcon name="back" /> Voltar à arena
    </RouterLink>

    <p v-if="loading && !ranking" role="status" class="mt-4 text-ash">Carregando a classificação…</p>
    <div v-if="failure" class="my-4">
      <p role="alert" class="text-ember">{{ failure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="load()">Tentar de novo</button>
    </div>

    <template v-if="ranking && viewer">
      <ArenaChapters v-model="chapter" :options="sections" label="Seção do ranking" />
      <section v-if="chapter === 'you'" class="ranking-summary mt-3" aria-labelledby="ranking-you">
        <div class="min-w-0">
          <h2 id="ranking-you" class="text-heading">Sua classificação</h2>
          <dl class="mt-2 flex flex-wrap gap-x-6 gap-y-2">
            <div v-if="viewer.position !== null">
              <dt>Posição</dt><dd>{{ number.format(viewer.position) }}º</dd>
            </div>
            <div>
              <dt>Divisão atual</dt><dd>{{ divisionName(viewer.divisionId) }}</dd>
            </div>
            <div>
              <dt>Elo</dt><dd>{{ number.format(viewer.rating) }}</dd>
            </div>
          </dl>
          <p v-if="viewer.position === null" class="mt-3 text-ash">
            {{ viewer.completedChallenges }} de {{ ranking.qualificationChallenges }} desafios concluídos.
            Participe como desafiante para entrar no ranking.
          </p>
        </div>
        <div v-if="highest" class="ranking-achievement">
          <span class="ranking-emblem ranking-emblem-large" :data-division="highest.id">
            <PixelIcon name="shield" :size="36" />
          </span>
          <div>
            <p class="text-sm text-ash">Maior conquista</p>
            <p class="font-display text-heading text-parchment">{{ highest.title }}</p>
          </div>
        </div>
      </section>

      <div class="mt-2">
        <section v-if="chapter === 'board'" class="min-w-0" aria-labelledby="ranking-board" :aria-busy="loading">
          <h2 id="ranking-board" class="text-heading">Classificação</h2>
          <p v-if="!ranking.entries.length" class="mt-3 text-ash">
            {{ ranking.page === 1 ? 'Nenhum trio se classificou ainda.' : 'Nenhum trio nesta página.' }}
          </p>
          <table v-else class="ranking-table mt-3">
            <caption class="sr-only">Classificação da arena por Elo</caption>
            <thead>
              <tr>
                <th scope="col"><span aria-hidden="true">#</span><span class="sr-only">Posição</span></th>
                <th scope="col">Trio</th>
                <th scope="col">Elo</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="(entry, index) in rows" :key="index" :class="{ 'entry-viewer': entry.isViewer }">
                <td class="ranking-number">{{ number.format(entry.position) }}º</td>
                <td>
                  <ul v-if="entry.trio.length" class="ranking-trio">
                    <li v-for="member in entry.trio" :key="member.classId">
                      <PixelIcon :name="classPresentation[member.classId].icon" :size="12" class="text-gold" />
                      <span>
                        {{ classPresentation[member.classId].name }}<span class="text-sm text-ash">, nível {{ number.format(member.level) }}</span>
                      </span>
                    </li>
                  </ul>
                  <span v-else class="text-ash">Trio indisponível</span>
                  <p class="mt-1 text-sm text-ash">
                    {{ divisionName(entry.divisionId) }}
                    <strong v-if="entry.isViewer" class="ml-2 text-gold">Você</strong>
                  </p>
                </td>
                <td class="ranking-number">{{ number.format(entry.rating) }}</td>
              </tr>
            </tbody>
          </table>
          <nav v-if="ranking.hasNextPage || ranking.page > 1 || rowPages > 1" aria-label="Páginas da classificação" class="ranking-pages">
            <button type="button" class="btn btn-secondary pixel-frame" :disabled="loading || (ranking.page === 1 && rowPage === 1)"
              @click="rowPage > 1 ? rowPage-- : load(ranking.page - 1, true)">Anterior</button>
            <span role="status">Página {{ ranking.page }}<template v-if="rowPages > 1"> · Grupo {{ rowPage }} de {{ rowPages }}</template></span>
            <button type="button" class="btn btn-secondary pixel-frame" :disabled="loading || (!ranking.hasNextPage && rowPage === rowPages)"
              @click="rowPage < rowPages ? rowPage++ : load(ranking.page + 1)">Próxima</button>
          </nav>
        </section>

        <section v-if="chapter === 'divisions'" class="min-w-0" aria-labelledby="ranking-divisions">
          <h2 id="ranking-divisions" class="text-heading">Títulos e emblemas</h2>
          <p class="mt-1 text-sm text-ash">As conquistas são permanentes e cosméticas.</p>
          <ul class="ranking-divisions mt-3">
            <li v-for="(division, index) in ranking.divisions.slice((divisionPage - 1) * 3, divisionPage * 3)" :key="division.id">
              <span class="ranking-emblem" :data-division="division.id"><PixelIcon name="shield" /></span>
              <div class="min-w-0">
                <p class="font-bold text-bone">{{ division.title }}</p>
                <p class="text-sm text-ash">
                  {{ division.minimumRating === 0 ? 'Ao se classificar' : `${number.format(division.minimumRating)} de Elo` }}
                </p>
              </div>
              <span v-if="(divisionPage - 1) * 3 + index <= highestIndex" class="ml-auto text-moss">
                <PixelIcon name="check" :size="12" /><span class="sr-only">Conquistado</span>
              </span>
            </li>
          </ul>
          <ItemPagination v-model:page="divisionPage" :total-pages="Math.ceil(ranking.divisions.length / 3)" label="Páginas de emblemas" />
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.ranking-page {
  container-type: inline-size;
}

.ranking-summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 1rem;
  border: 1px solid var(--color-iron);
  border-left: 3px solid var(--color-gold);
  background-color: var(--color-crypt);
}

.ranking-summary dt {
  color: var(--color-ash);
  font-size: .875rem;
}

.ranking-summary dd {
  color: var(--color-parchment);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
}

.ranking-achievement {
  display: flex;
  align-items: center;
  gap: .75rem;
}

.ranking-content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.5rem;
}

@container (min-width: 42rem) {
  .ranking-content {
    grid-template-columns: minmax(0, 1fr) minmax(14rem, 27%);
  }
}

.ranking-table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}

.ranking-table th,
.ranking-table td {
  padding: .6rem .5rem;
  border-bottom: 1px solid var(--color-iron);
  vertical-align: top;
}

.ranking-table th {
  color: var(--color-parchment);
}

.ranking-table :is(th, td):last-child {
  text-align: right;
}

.ranking-table .entry-viewer {
  background-color: var(--color-crypt);
}

.ranking-number {
  width: 1%;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.ranking-trio {
  display: flex;
  flex-wrap: wrap;
  gap: .125rem .75rem;
  overflow-wrap: anywhere;
}

.ranking-trio li {
  display: flex;
  align-items: baseline;
  gap: .25rem;
}

.ranking-trio li svg {
  align-self: center;
}

.ranking-pages {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: .5rem;
  margin-top: .75rem;
}

.ranking-divisions li {
  display: flex;
  align-items: center;
  gap: .6rem;
  padding: .45rem 0;
  border-top: 1px solid var(--color-iron);
}

.ranking-emblem {
  display: grid;
  flex: none;
  place-items: center;
  width: 2.25rem;
  height: 2.25rem;
  color: var(--color-gold);
  background-color: var(--color-ink);
  border: 1px solid var(--color-iron-strong);
}

.ranking-emblem-large {
  width: 3.25rem;
  height: 3.25rem;
  border-color: currentColor;
}

.ranking-emblem[data-division="bronze"] { color: #c18a68; }
.ranking-emblem[data-division="silver"] { color: #b5bfc8; }
.ranking-emblem[data-division="gold"] { color: #e0bc66; }
.ranking-emblem[data-division="platinum"] { color: #8ac3b3; }
.ranking-emblem[data-division="diamond"] { color: #95bdf0; }
.ranking-emblem[data-division="master"] { color: #c6a3df; }
.ranking-emblem[data-division="legendary"] { color: #ed9d79; }
</style>
