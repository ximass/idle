<script setup lang="ts">
import type { Character, CraftingQuote, CraftingQueueEntry } from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { unitsLabel } from "../activity";
import { describeError } from "../api/client";
import ItemPagination from "../components/ItemPagination.vue";
import FilterChips from "../components/FilterChips.vue";
import { useItemPagination } from "../composables/useItemPagination";
import { useEconomyPageSize } from "../composables/useEconomyPageSize";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { maxQueueQuantity as maxQuantity } from "../components/craftingQuantity";
import PixelIcon from "../components/PixelIcon.vue";
import { classPresentation, itemPresentation } from "../content/labels";
import { recipeName } from "../content/professions";
import { createIntentKeys } from "../equipment";
import { formatDecimal, formatDuration, formatShortDuration } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useProfessionsStore } from "../stores/professions";

/**
 * Revisão e início da fila fixa de fabricação (D-305). A cotação é do servidor; o início só é liberado
 * depois que ele confirma estoque e ouro para a fila exatamente como está.
 */
const props = defineProps<{ character: Character; reviewImmediately?: boolean; disabledReason?: string | undefined }>();
const open = defineModel<boolean>("open", { required: true });
const queue = defineModel<CraftingQueueEntry[]>("queue", { required: true });

const professions = useProfessionsStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();

const limitMs = computed(() => professions.catalog?.activityLimitMs ?? 43_200_000);

const entries = computed(() => queue.value.map((entry) => {
  const recipe = professions.catalog?.recipes.find(({ id }) => id === entry.recipeId);
  return { ...entry, name: recipeName(entry.recipeId), durationMs: (recipe?.durationMs ?? 0) * entry.quantity };
}));
const rowCount = useEconomyPageSize(2, 3, 4);
const { page, totalPages, pageItems: queuePage, resetPage } = useItemPagination(entries, rowCount);
const units = computed(() => queue.value.reduce((sum, { quantity }) => sum + quantity, 0));
const localDurationMs = computed(() => entries.value.reduce((sum, { durationMs }) => sum + durationMs, 0));
const overLimit = computed(() => localDurationMs.value > limitMs.value);
const queueKey = computed(() => JSON.stringify(queue.value.map(({ recipeId, quantity }) => [recipeId, quantity])));

type QuoteState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "error"; readonly message: string }
  | { readonly status: "ready"; readonly quote: CraftingQuote; readonly key: string };
const quoteState = ref<QuoteState>({ status: "idle" });
let timer: ReturnType<typeof setTimeout> | undefined;
let sequence = 0;

function refresh(): void {
  clearTimeout(timer);
  const current = ++sequence;
  if (!open.value || queue.value.length === 0 || overLimit.value) {
    quoteState.value = { status: "idle" };
    return;
  }
  quoteState.value = { status: "loading" };
  const snapshot = queue.value.map(({ recipeId, quantity }) => ({ recipeId, quantity }));
  const key = queueKey.value;
  timer = setTimeout(async () => {
    try {
      const quote = await professions.quote(props.character.id, snapshot);
      if (current === sequence) quoteState.value = { status: "ready", quote, key };
    } catch (error) {
      if (current === sequence) quoteState.value = { status: "error", message: describeError(error) };
    }
  }, 250);
}

watch([open, queueKey, () => props.character.id], refresh, { immediate: true });
onBeforeUnmount(() => {
  clearTimeout(timer);
  sequence++;
});

const ready = computed(() => quoteState.value.status === "ready" && quoteState.value.key === queueKey.value ? quoteState.value.quote : null);
const needs = computed(() => {
  const quote = ready.value;
  if (quote === null) return [];
  return quote.reservation.stacks.map(({ itemId, quantity }) => {
    const available = quote.available.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0";
    const missing = BigInt(quantity) - BigInt(available);
    return { itemId, name: itemPresentation(itemId).name, quantity, available, missing: missing > 0n ? missing.toString() : null };
  });
});
const { page: materialsPage, totalPages: materialsPages, pageItems: materials, resetPage: resetMaterialsPage } = useItemPagination(needs, rowCount);
const goldMissing = computed(() => {
  const quote = ready.value;
  if (quote === null) return null;
  const missing = BigInt(quote.reservation.gold) - BigInt(quote.available.gold);
  return missing > 0n ? missing.toString() : null;
});

function setQuantity(index: number, value: number): void {
  const next = Number.isFinite(value) ? Math.min(maxQuantity, Math.max(1, Math.trunc(value))) : 1;
  queue.value = queue.value.map((entry, position) => position === index ? { ...entry, quantity: next } : entry);
}

function remove(index: number): void {
  const next = queue.value.filter((_, position) => position !== index);
  queue.value = next;
  if (next.length === 0) open.value = false;
}

function onInput(index: number, event: Event): void {
  const target = event.target;
  if (target instanceof HTMLInputElement && target.value !== "") setQuantity(index, target.valueAsNumber);
}

const starting = ref(false);
const failure = ref<string | null>(null);
const canStart = computed(() => ready.value?.sufficient === true && !overLimit.value && !starting.value && props.disabledReason === undefined);

watch(open, (value) => {
  if (value) failure.value = null;
});

async function start(): Promise<void> {
  if (!canStart.value) return;
  const snapshot = queue.value.map(({ recipeId, quantity }) => ({ recipeId, quantity }));
  const intent = `crafting:${props.character.id}:${queueKey.value}`;
  starting.value = true;
  failure.value = null;
  try {
    await activities.startCrafting(props.character.id, snapshot, intents.get(intent));
    intents.settle(intent);
    open.value = false;
    queue.value = [];
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    starting.value = false;
  }
}
const section = ref<"queue" | "reserve" | "rules">("queue");
const sections = [{ id: "queue", label: "Fila" }, { id: "reserve", label: "Reserva" }, { id: "rules", label: "Regras" }] as const;
watch(open, () => { section.value = props.reviewImmediately ? "reserve" : "queue"; resetPage(); resetMaterialsPage(); });
</script>

<template>
  <AdaptiveDialog width="wide" v-model:open="open" title="Fila de fabricação" :description="`Fabricante: ${classPresentation[character.classId].name}`">
    <FilterChips v-model="section" :options="sections" label="Seção da fila de fabricação" />
    <template v-if="section === 'queue'">
    <p class="mt-2 text-sm text-ash">A fila é fixa: para alterá-la, encerre a atividade e inicie outra.</p>

    <ol class="mt-3 grid gap-2" aria-label="Receitas da fila">
      <li v-for="(entry, index) in queuePage" :key="entry.recipeId" class="entry">
        <p class="min-w-0 flex-1 basis-40 font-bold text-parchment wrap-anywhere">{{ (page - 1) * rowCount + index + 1 }}. {{ entry.name }}</p>
        <div class="flex items-center gap-1" role="group" :aria-label="`Quantidade: ${entry.name}`">
          <button type="button" class="stepper" :disabled="starting || entry.quantity <= 1"
            :aria-label="`Menos uma unidade: ${entry.name}`" @click="setQuantity((page - 1) * rowCount + index, entry.quantity - 1)">
            <PixelIcon name="minus" />
          </button>
          <input
            class="field w-20 text-center"
            type="number"
            inputmode="numeric"
            min="1"
            :max="maxQuantity"
            :value="entry.quantity"
            :disabled="starting"
            :aria-label="`Unidades: ${entry.name}`"
            @change="onInput((page - 1) * rowCount + index, $event)"
          >
          <button type="button" class="stepper" :disabled="starting || entry.quantity >= maxQuantity"
            :aria-label="`Mais uma unidade: ${entry.name}`" @click="setQuantity((page - 1) * rowCount + index, entry.quantity + 1)">
            <PixelIcon name="plus" />
          </button>
          <button type="button" class="stepper" :disabled="starting" :aria-label="`Remover da fila: ${entry.name}`" @click="remove((page - 1) * rowCount + index)">
            <PixelIcon name="close" />
          </button>
        </div>
      </li>
    </ol>
    <ItemPagination v-model:page="page" :total-pages="totalPages" label="Receitas da fila de fabricação" />

    <div class="mt-4">
      <p class="flex flex-wrap justify-between gap-x-3">
        <span class="font-bold">Duração total da fila</span>
        <span :class="overLimit ? 'font-bold text-ember' : ''">
          {{ formatShortDuration(localDurationMs) }} de {{ formatDuration(limitMs) }}
        </span>
      </p>
      <div
        class="bar mt-1"
        role="meter"
        aria-label="Duração da fila em relação ao limite"
        :aria-valuenow="Math.min(localDurationMs, limitMs)"
        aria-valuemin="0"
        :aria-valuemax="limitMs"
      >
        <div class="fill" :class="{ over: overLimit }" :style="{ width: `${Math.min(1, localDurationMs / limitMs) * 100}%` }" />
      </div>
      <p class="mt-1 text-sm text-ash">{{ unitsLabel(units) }}.</p>
      <p v-if="overLimit" role="alert" class="mt-2 text-ember">
        A fila passa do limite de {{ formatDuration(limitMs) }}. Reduza as quantidades para iniciar.
      </p>
    </div>

    </template>
    <section v-else-if="section === 'reserve'" class="mt-2" aria-labelledby="quote-title">
      <h3 id="quote-title" class="text-heading">{{ reviewImmediately && entries[0] ? entries[0].name : "Reserva de insumos e ouro" }}</h3>
      <p v-if="overLimit" class="mt-2 text-ash">A reserva é calculada quando a fila cabe no limite.</p>
      <p v-else-if="quoteState.status === 'loading' || (quoteState.status === 'ready' && ready === null)" role="status" class="mt-2 text-ash">
        Calculando a reserva no servidor…
      </p>
      <div v-else-if="quoteState.status === 'error'" class="mt-2">
        <p role="alert" class="text-ember">{{ quoteState.message }}</p>
        <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="refresh">Tentar de novo</button>
      </div>
      <template v-else-if="ready">
        <ul class="mt-2 grid gap-1.5" aria-label="Insumos reservados">
          <li v-for="need in materials" :key="need.itemId" class="need">
            <span class="min-w-0 flex-1 basis-36">{{ need.name }}</span>
            <span class="text-sm text-ash">Precisa de {{ formatDecimal(need.quantity) }}, disponível {{ formatDecimal(need.available) }}.</span>
            <strong v-if="need.missing" class="text-sm text-ember">Faltam {{ formatDecimal(need.missing) }}.</strong>
            <strong v-else class="text-sm text-moss">Suficiente.</strong>
          </li>
          <li class="need">
            <span class="min-w-0 flex-1 basis-36">Ouro</span>
            <span class="text-sm text-ash">
              Precisa de {{ formatDecimal(ready.reservation.gold) }}, disponível {{ formatDecimal(ready.available.gold) }}.
            </span>
            <strong v-if="goldMissing" class="text-sm text-ember">Faltam {{ formatDecimal(goldMissing) }}.</strong>
            <strong v-else class="text-sm text-moss">Suficiente.</strong>
          </li>
        </ul>
        <ItemPagination v-model:page="materialsPage" :total-pages="materialsPages" label="Insumos da reserva" />
        <p v-if="ready.sufficient" class="mt-3 text-moss">
          Há insumos e ouro para toda a fila. A duração confirmada é de {{ formatShortDuration(ready.durationMs) }}.
        </p>
        <p v-else role="alert" class="mt-3 text-ember">Insumos ou ouro insuficientes. Reduza a fila ou obtenha o que falta.</p>
        <button type="button" class="btn btn-secondary pixel-frame mt-3" @click="refresh">Atualizar reserva</button>
      </template>
    </section>

    <section v-else class="note mt-2">
      <h3 class="font-bold text-parchment">Como a fila funciona</h3>
      <ul class="mt-2 grid list-disc gap-1 pl-5 text-sm">
        <li>A fila é fixa: para alterá-la, encerre a atividade e inicie outra.</li>
        <li>Os insumos e o ouro de toda a fila ficam reservados ao iniciar. Cada unidade só os consome quando termina.</li>
        <li>Produtos intermediários não alimentam as entradas seguintes da mesma fila. Fabrique o refino e o produto final em filas separadas.</li>
        <li>Ao encerrar, a unidade em andamento não gera produto e as não concluídas devolvem insumos e ouro.</li>
      </ul>
    </section>

    <p v-if="disabledReason" class="mt-4 text-sm text-gold">{{ disabledReason }}</p>
    <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">Voltar às receitas</button>
      <button v-if="section !== 'reserve'" type="button" class="btn btn-primary pixel-frame" @click="section = 'reserve'">Revisar reserva</button>
      <button v-else type="button" class="btn btn-primary pixel-frame" :disabled="!canStart" @click="start">
        {{ starting ? "Iniciando…" : "Iniciar fabricação" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.note {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-gold);
  background: var(--color-slate);
}

.entry {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.5rem;
  border: 1px solid var(--color-iron);
  background: var(--color-slate);
}

.stepper {
  display: grid;
  width: 2.75rem;
  height: 2.75rem;
  place-items: center;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-crypt);
}

.stepper:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.need {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.125rem 0.625rem;
  padding: 0.375rem 0;
  border-bottom: 1px solid var(--color-iron);
}

.bar {
  height: 8px;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.fill {
  height: 100%;
  background-color: var(--color-gold);
}

.fill.over {
  background-color: var(--color-blood);
}
</style>
