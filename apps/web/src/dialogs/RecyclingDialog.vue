<script setup lang="ts">
import { useItemPagination } from "../composables/useItemPagination";
import FilterChips from "../components/FilterChips.vue";
import ItemPagination from "../components/ItemPagination.vue";
import type { RecyclingConfirmRequest, RecyclingPreview, RecyclingResult, RecyclingSelection } from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { ApiRequestError, describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { useEconomyPageSize } from "../composables/useEconomyPageSize";
import EnhancementTag from "../components/EnhancementTag.vue";
import RaritySummary from "../components/RaritySummary.vue";
import { ineligibleReasons, rarityRank } from "../capital";
import { itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import { createIntentKeys, outcomeUnknown } from "../equipment";
import { formatDecimal } from "../format";
import { useCapitalStore } from "../stores/capital";
import { useInventoryStore } from "../stores/inventory";

/**
 * Prévia e confirmação de uma reciclagem (D-315 e D-316). A prévia é do servidor e a confirmação envia exatamente os itens
 * e o pó que ela listou; se algo mudou, o servidor recusa o lote inteiro e a prévia precisa ser refeita.
 */
const linesPerPage = useEconomyPageSize(2, 3, 6);
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ selection: RecyclingSelection | null; title: string }>();
const emit = defineEmits<{ recycled: [result: RecyclingResult] }>();

const capital = useCapitalStore();
const inventory = useInventoryStore();
const intents = createIntentKeys();

const preview = ref<RecyclingPreview | null>(null);
const loading = ref(false);
const previewFailure = ref<string | null>(null);
const confirming = ref(false);
const failure = ref<string | null>(null);
const stale = ref(false);
const result = ref<RecyclingResult | null>(null);
let sequence = 0;

async function loadPreview(): Promise<void> {
  const selection = props.selection;
  const current = ++sequence;
  if (selection === null || !open.value || result.value !== null) return;
  loading.value = true;
  previewFailure.value = null;
  try {
    const loaded = await capital.previewRecycling(selection);
    if (current !== sequence) return;
    preview.value = loaded;
    failure.value = null;
    stale.value = false;
  } catch (error) {
    if (current === sequence) previewFailure.value = describeError(error);
  } finally {
    if (current === sequence) loading.value = false;
  }
}

watch([open, () => props.selection], ([isOpen], [wasOpen]) => {
  if (!isOpen) {
    sequence++;
    return;
  }
  if (!wasOpen) {
    preview.value = null;
    result.value = null;
    failure.value = null;
    stale.value = false;
  }
  void loadPreview();
}, { immediate: true });
onBeforeUnmount(() => {
  sequence++;
});

const items = computed(() => (preview.value?.items ?? []).map((entry) => ({
  ...entry,
  name: itemPresentation(entry.definitionId).name,
  rarityName: rarityPresentation[entry.rarity],
  slotName: slotPresentation[entry.slot].name,
  enhanced: entry.enhancementLevel > 0,
  returned: BigInt(entry.returnedDust) > 0n,
// As raridades mais altas abrem a lista; a confirmação continua enviando a ordem da prévia do servidor.
})).toSorted((a, b) => rarityRank(b.rarity) - rarityRank(a.rarity)));
const rarities = computed(() => items.value.map(({ rarity }) => rarity));
// O destaque de Raro ou superior ocupa o lugar de uma linha nas telas pequenas.
const pageSize = computed(() => linesPerPage.value === 2 && rarities.value.some((rarity) => rarityRank(rarity) >= rarityRank("rare"))
  ? 1 : linesPerPage.value);
const enhancedCount = computed(() => items.value.filter(({ enhanced }) => enhanced).length);
const ineligible = computed(() => (preview.value?.ineligible ?? []).map((entry) => ({
  ...entry,
  reason: ineligibleReasons[entry.reason],
  name: (() => {
    const known = inventory.inventory?.equipment.find(({ id }) => id === entry.equipmentId);
    return known === undefined ? "Item" : itemPresentation(known.definitionId).name;
  })(),
})));

const group = ref<"eligible" | "excluded">("eligible");
const groups = computed(() => [{ id: "eligible", label: `A reciclar (${items.value.length})` }, { id: "excluded", label: `Excluídos (${ineligible.value.length})` }] as const);
watch([open, preview], () => { group.value = "eligible"; });
const canConfirm = computed(() => preview.value !== null && preview.value.items.length > 0 && !loading.value
  && !confirming.value && result.value === null);

function confirmBody(target: RecyclingPreview): RecyclingConfirmRequest {
  const selection = props.selection;
  const body: RecyclingConfirmRequest = {
    equipmentIds: target.items.map(({ equipmentId }) => equipmentId),
    expectedTotalDust: target.totalDust,
  };
  if (selection?.kind === "saved-rule") return { ...body, rule: selection };
  if (selection?.kind === "rule") return { ...body, rule: selection };
  return body;
}

async function confirm(): Promise<void> {
  const target = preview.value;
  if (!canConfirm.value || target === null) return;
  const body = confirmBody(target);
  const intent = `recycle:${JSON.stringify(body)}`;
  confirming.value = true;
  failure.value = null;
  stale.value = false;
  try {
    const done = await capital.confirmRecycling(body, intents.get(intent));
    intents.settle(intent);
    result.value = done;
    emit("recycled", done);
  } catch (error) {
    failure.value = describeError(error);
    // O servidor recusa o lote inteiro (404 ou 409) quando algo mudou desde a prévia: é preciso refazê-la.
    stale.value = error instanceof ApiRequestError && (error.status === 404 || error.status === 409);
    if (!outcomeUnknown(error)) intents.settle(intent);
  } finally {
    confirming.value = false;
  }
}
const { page: itemsPage, totalPages: itemsPages, pageItems: itemsVisible, resetPage: resetItemsPage } = useItemPagination(items, pageSize);
watch(open, resetItemsPage);
const { page: ineligiblePage, totalPages: ineligiblePages, pageItems: ineligibleVisible, resetPage: resetIneligiblePage } = useItemPagination(ineligible, linesPerPage);
watch(open, resetIneligiblePage);
</script>

<template>
  <AdaptiveDialog width="wide" v-model:open="open" :title="title">
    <div v-if="result" class="grid gap-3" role="status">
      <p class="text-lg font-bold text-moss">Reciclagem concluída</p>
      <p>
        {{ result.items.length === 1 ? "1 item foi destruído" : `${result.items.length} itens foram destruídos` }} e você recebeu
        <strong class="text-gold">{{ formatDecimal(result.totalDust) }} de pó de aprimoramento</strong>.
      </p>
    </div>

    <template v-else>
      <p v-if="preview === null && previewFailure === null" role="status" class="text-ash">Calculando a prévia no servidor…</p>
      <div v-else-if="preview === null" role="alert">
        <p class="text-ember">{{ previewFailure }}</p>
        <button type="button" class="btn btn-secondary pixel-frame mt-3" @click="loadPreview">Tentar de novo</button>
      </div>

      <div v-else class="grid gap-2">
        <p class="notice">
          Reciclar destrói os itens para sempre e devolve pó de aprimoramento, nunca ouro.
        </p>

        <div v-if="failure" role="alert" class="grid gap-2">
          <p class="text-ember">{{ failure }}</p>
          <p v-if="stale" class="text-sm text-bone">
            Algo mudou desde a prévia (um item foi equipado, vendido ou aprimorado). Nada foi reciclado: refaça a prévia para
            confirmar de novo.
          </p>
          <button v-if="stale" type="button" class="btn btn-secondary pixel-frame justify-self-start" :disabled="loading" @click="loadPreview">
            Refazer a prévia
          </button>
        </div>

        <p v-if="loading" role="status" class="text-sm text-ash">Atualizando a prévia…</p>

        <p v-if="preview.truncated" class="notice" data-testid="recycling-truncated">
          A regra casa com mais itens do que cabem em um lote. Esta prévia lista só os primeiros {{ preview.batchLimit }}; depois de
          confirmar, execute a regra de novo para os próximos.
        </p>

        <FilterChips v-if="ineligible.length" v-model="group" :options="groups" label="Itens da prévia de reciclagem" />
        <section v-if="group === 'eligible'" aria-labelledby="rec-items" class="grid gap-2">
          <h3 id="rec-items" class="font-sans text-base font-bold text-ash">
            Itens a reciclar ({{ items.length }})
          </h3>
          <RaritySummary :rarities="rarities" />
          <ul v-if="items.length" class="recycle-items grid gap-1" aria-label="Itens a reciclar">
            <li v-for="entry in itemsVisible" :key="entry.equipmentId" class="entry" :class="{ enhanced: entry.enhanced }">
              <div class="min-w-0 flex-1 basis-40">
                <p class="font-bold text-parchment wrap-anywhere">{{ entry.name }} <EnhancementTag :level="entry.enhancementLevel" /></p>
                <p class="text-sm text-ash">
                  <span class="font-bold" :class="entry.rarityName.className">{{ entry.rarityName.name }}</span>,
                  {{ entry.slotName.toLowerCase() }}, nível {{ entry.minimumLevel }}+
                </p>
                <p v-if="entry.enhanced" class="text-sm font-bold text-gold">Aprimorado: o item e o aprimoramento serão destruídos.</p>
              </div>
              <p class="ml-auto text-right">
                <span class="font-bold text-gold">{{ formatDecimal(entry.dust) }} pó</span>
                <span v-if="entry.returned" class="block text-sm text-ash">
                  {{ formatDecimal(entry.baseDust) }} base + {{ formatDecimal(entry.returnedDust) }} devolvido
                </span>
              </p>
            </li>
          </ul>
          <p v-else class="text-ash">Nenhum item elegível agora. Equipados nunca são reciclados e aprimorados só entram quando a regra os inclui.</p>
          <ItemPagination v-model:page="itemsPage" :total-pages="itemsPages" label="Itens a reciclar" />
        </section>

        <p v-if="enhancedCount > 0" class="text-sm text-gold">
          {{ enhancedCount === 1 ? "1 item aprimorado" : `${enhancedCount} itens aprimorados` }} nesta prévia.
        </p>

        <section v-if="group === 'excluded' && ineligible.length" aria-labelledby="rec-ineligible" class="grid gap-2">
          <h3 id="rec-ineligible" class="font-sans text-base font-bold text-ash">Fora desta reciclagem</h3>
          <ul class="grid gap-1 text-sm" aria-label="Itens inelegíveis">
            <li v-for="entry in ineligibleVisible" :key="entry.equipmentId">
              <span class="font-bold">{{ entry.name }}</span>: {{ entry.reason }}
            </li>
          </ul>
          <ItemPagination v-model:page="ineligiblePage" :total-pages="ineligiblePages" label="Itens excluídos da reciclagem" />
        </section>

        <p class="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-iron pt-3 text-lg">
          <span class="font-bold">Pó total a receber</span>
          <strong class="text-gold" data-testid="recycling-total">{{ formatDecimal(preview.totalDust) }}</strong>
        </p>

      </div>
    </template>

    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" @click="open = false">{{ result ? "Concluir" : "Cancelar" }}</button>
      <button v-if="!result && group === 'excluded'" type="button" class="btn btn-secondary pixel-frame" @click="group = 'eligible'">Ver selecionados</button>
      <button v-else-if="!result" type="button" class="btn btn-primary pixel-frame" :disabled="!canConfirm" @click="confirm">
        {{ confirming ? "Reciclando…" : preview && preview.items.length ? `Reciclar ${preview.items.length === 1 ? "1 item" : `${preview.items.length} itens`}` : "Reciclar" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.notice {
  padding: 0.375rem 0.625rem;
  border-left: 3px solid var(--color-gold);
  background: var(--color-slate);
  font-size: 0.875rem;
  line-height: 1.25rem;
}

.entry {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.25rem 0.75rem;
  padding: 0.5rem 0.625rem;
  border: 1px solid var(--color-iron);
  background: var(--color-slate);
}

.entry.enhanced {
  border-color: var(--color-gold);
  border-left-width: 3px;
}
@media (min-width: 48rem) { .recycle-items { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
</style>
