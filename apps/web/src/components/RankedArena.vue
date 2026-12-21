<script setup lang="ts">
import { type RankedArenaOverview, type RankedMatch, rankedArenaOverview, rankedMatch, rankedMatchList } from "@medieval-rpg/contracts";
import { computed, onMounted, onUnmounted, ref } from "vue";
import { describeError, request } from "../api/client";
import { trainingOutcomeLabels } from "../arena";
import { classPresentation } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { useBadgesStore } from "../stores/badges";
import { useSessionStore } from "../stores/session";
import ClassSigil from "./ClassSigil.vue";
import ItemPagination from "./ItemPagination.vue";
import { useItemPagination } from "../composables/useItemPagination";
import PixelIcon from "./PixelIcon.vue";

const emit = defineEmits<{ formation: [] }>();
const props = defineProps<{ formationReady: boolean }>();
const session = useSessionStore();
const badges = useBadgesStore();
const intent = createIntentKeys();
const overview = ref<RankedArenaOverview | null>(null);
const history = ref<RankedMatch[]>([]);
const searching = ref(false);
const loading = ref(false);
const loadFailure = ref("");
const matchFailure = ref("");
const lastMatchId = ref("");
const clock = ref(Date.now());
const nextAttemptAt = ref<number | null>(null);
let timer: ReturnType<typeof setInterval> | undefined;
let ticks = 0;

const pending = computed(() => overview.value?.pendingMatchId != null);
const canSearch = computed(() => props.formationReady && !searching.value && !loading.value
  && !pending.value && (overview.value?.remainingAttempts ?? 0) > 0);
const timeToAttempt = computed(() => {
  if (nextAttemptAt.value === null) return "";
  const minutes = Math.ceil(Math.max(0, nextAttemptAt.value - clock.value) / 60_000);
  if (minutes === 0) return "menos de 1 min";
  const hours = Math.floor(minutes / 60);
  if (hours === 0) return `${minutes} min`;
  return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
});
const { page, pageItems, totalPages } = useItemPagination(history, 1);
const latestResult = computed(() => history.value.find(({ id }) => id === lastMatchId.value));

async function load(): Promise<void> {
  if (loading.value) return;
  loading.value = true;
  try {
    const [state, matches] = await Promise.all([
      request("/arena/ranked", rankedArenaOverview, { token: session.token }),
      request("/arena/ranked/history", rankedMatchList, { token: session.token }),
    ]);
    clock.value = Date.now();
    overview.value = state;
    badges.setRanked(state);
    nextAttemptAt.value = state.nextAttemptInMs === null ? null : clock.value + state.nextAttemptInMs;
    history.value = matches;
    loadFailure.value = "";
  } catch (error) {
    loadFailure.value = describeError(error);
  } finally {
    loading.value = false;
  }
}

async function search() {
  if (!canSearch.value) return;
  searching.value = true;
  matchFailure.value = "";
  try {
    const match = await request("/arena/ranked", rankedMatch, {
      method: "POST", token: session.token, body: {}, idempotencyKey: intent.get("ranked"),
    });
    intent.settle("ranked");
    lastMatchId.value = match.id;
    await load();
  } catch (error) {
    matchFailure.value = describeError(error);
    await load();
  } finally {
    searching.value = false;
  }
}

const ratingChange = (match: Extract<RankedMatch, { status: "completed" }>) =>
  (match.ratingAfter - match.ratingBefore).toLocaleString("pt-BR", { signDisplay: "exceptZero" });
const dateText = (value: string) => new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

onMounted(() => {
  void load();
  timer = setInterval(() => {
    clock.value = Date.now();
    ticks += 1;
    const recharged = nextAttemptAt.value !== null && clock.value >= nextAttemptAt.value;
    if (!searching.value && !document.hidden && (ticks % 30 === 0 || (ticks % 3 === 0 && (pending.value || recharged)))) {
      void load();
    }
  }, 1_000);
});
onUnmounted(() => clearInterval(timer));
</script>

<template>
  <section class="ranked-section" aria-labelledby="ranked-arena">
    <h2 id="ranked-arena" class="text-heading">Arena ranqueada</h2>
    <p class="mt-1 text-sm text-ash">Enfrente trios de outras contas. Seu trio também pode defender enquanto você estiver offline.</p>
    <p v-if="overview === null && !loadFailure" role="status" class="mt-3 text-ash">Carregando a ranqueada…</p>
    <template v-if="overview">
      <div class="ranked-panel pixel-frame mt-3">
        <dl class="flex flex-wrap gap-x-6 gap-y-2">
          <div>
            <dt class="text-sm text-ash">Elo</dt>
            <dd class="text-heading tabular-nums text-parchment">{{ overview.rating }}</dd>
          </div>
          <div>
            <dt class="text-sm text-ash">Tentativas</dt>
            <dd class="text-heading tabular-nums text-parchment">{{ overview.remainingAttempts }} / {{ overview.maxAttempts }}</dd>
          </div>
        </dl>
        <button type="button" class="btn btn-primary pixel-frame ranked-action" :disabled="!canSearch || Boolean(loadFailure)" @click="search">
          <PixelIcon name="target" />
          {{ searching ? "Buscando…" : "Buscar adversário" }}
        </button>
        <p v-if="timeToAttempt" class="text-sm text-ash">Próxima tentativa em {{ timeToAttempt }}</p>
      </div>
      <p v-if="!formationReady" class="mt-2 text-sm text-ash">
        <a href="#arena-formation" @click.prevent="emit('formation')" class="font-bold text-gold underline underline-offset-4">Salve sua formação</a> para buscar um adversário.
      </p>
      <p v-if="pending" role="status" class="mt-2 text-sm text-ash">Partida em andamento. O resultado aparecerá aqui.</p>
      <p v-if="matchFailure" role="alert" class="mt-2 text-ember">{{ matchFailure }}</p>
      <p v-if="latestResult?.status === 'completed'" role="status" class="sr-only">
        {{ trainingOutcomeLabels[latestResult.outcome] }} · {{ ratingChange(latestResult) }} Elo
      </p>
      <p v-if="latestResult?.status === 'failed'" role="alert" class="mt-2 text-ember">
        A partida foi interrompida. Sua tentativa continua disponível.
      </p>

      <h3 class="mt-5 font-bold text-parchment">Partidas recentes</h3>
      <p v-if="history.length === 0" class="mt-1 text-sm text-ash">Nenhuma partida ainda.</p>
      <ul v-else class="mt-1 divide-y divide-iron border-y border-iron">
        <li v-for="match in pageItems" :key="match.id" class="flex flex-wrap items-center justify-between gap-x-3 py-2">
          <div class="min-w-0">
            <p class="text-sm text-ash">{{ match.side === "offense" ? "Ataque" : "Defesa" }} · {{ dateText(match.createdAt) }}</p>
            <template v-if="match.status === 'completed'">
              <p class="font-bold text-parchment">
                {{ trainingOutcomeLabels[match.outcome] }} · {{ ratingChange(match) }} Elo
              </p>
              <div class="mt-1 flex gap-1" :aria-label="Object.values(match.opponent).map((id) => classPresentation[id].name).join(', ')" role="img">
                <ClassSigil v-for="(id, position) in match.opponent" :key="position" :class-id="id" size="xs" />
              </div>
            </template>
            <p v-else class="font-bold text-parchment">{{ match.status === "pending" ? "Em andamento" : "Interrompida" }}</p>
          </div>
          <RouterLink v-if="match.status === 'completed'" :to="{ name: 'ranked-replay', params: { matchId: match.id } }"
            class="inline-flex min-h-11 items-center gap-1 font-bold text-gold underline underline-offset-4 hover:text-gold-bright">
            Ver combate
            <PixelIcon name="back" class="rotate-180" />
          </RouterLink>
        </li>
      </ul>
      <ItemPagination v-model:page="page" :total-pages="totalPages" label="Páginas das partidas" />
    </template>
    <div v-if="loadFailure" class="mt-3">
      <p role="alert" class="text-ember">{{ loadFailure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="load">Tentar de novo</button>
    </div>
  </section>
</template>

<style scoped>
.ranked-panel {
  display: grid;
  align-items: start;
  gap: .75rem 1rem;
  padding: 1rem;
  background: var(--color-ink);
}

.ranked-action {
  justify-self: start;
}

@media (min-width: 48rem) {
  .ranked-panel {
    grid-template-columns: 1fr auto;
  }

  .ranked-action {
    justify-self: end;
  }
}
.ranked-section { margin-top:.4rem; }
@media (max-width: 47.99rem), (max-height: 44rem) {
  .ranked-panel { margin-top:.35rem; padding:.55rem .7rem; gap:.35rem; }
  .ranked-section h3 { margin-top:.45rem; }
  .ranked-section li { padding-block:.25rem; }
}
</style>
