<script setup lang="ts">
import { useItemPagination } from "../../composables/useItemPagination";
import ItemPagination from "../ItemPagination.vue";
import { useLedgerCapacity } from "../../composables/useLedgerCapacity";
import { classId, equipmentRarity, equipmentSlot, ENHANCEMENT_MAX_LEVEL, type MarketBrowseListing, type MarketBrowseQuery } from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { describeError } from "../../api/client";
import { classPresentation, itemPresentation, rarityPresentation, slotPresentation, stackableItemIds } from "../../content/labels";
import MarketPurchaseDialog from "../../dialogs/MarketPurchaseDialog.vue";
import { digitsOnly, formatRemaining, gold } from "../../market";
import { useMarketStore } from "../../stores/market";
import FilterChips from "../FilterChips.vue";
import MarketItem from "./MarketItem.vue";
import PixelIcon from "../PixelIcon.vue";

/**
 * Comprar: anúncios compráveis do menor preço ao maior. Filtros de pilha e de equipamento nunca são enviados juntos (a API
 * recusa a mistura): cada tipo mostra só os seus. Cada mudança relê a primeira página; "Carregar mais" segue o cursor.
 */
const market = useMarketStore();
const filtersOpen = ref(false);

const kinds = [
  { id: "all", label: "Tudo" },
  { id: "stack", label: "Materiais e itens" },
  { id: "equipment", label: "Equipamentos" },
] as const;
type Kind = (typeof kinds)[number]["id"];

const kind = ref<Kind>("all");
const itemId = ref("");
const slot = ref("");
const classFilter = ref("");
const rarity = ref("");
const minEnhancement = ref("");
const maxEnhancement = ref("");
const maxLevel = ref("");

const stackItems = stackableItemIds();
const enhancementLevels = Array.from({ length: ENHANCEMENT_MAX_LEVEL + 1 }, (_, level) => level);

const listings = ref<MarketBrowseListing[]>([]);
const nextCursor = ref<string | null>(null);
const loaded = ref(false);
const loading = ref(false);
const loadingMore = ref(false);
const failure = ref<string | null>(null);
const now = ref(Date.now());
let sequence = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

const rangeInvalid = computed(() => minEnhancement.value !== "" && maxEnhancement.value !== ""
  && Number(minEnhancement.value) > Number(maxEnhancement.value));
const levelInvalid = computed(() => maxLevel.value !== "" && (Number(maxLevel.value) < 1 || Number(maxLevel.value) > 1000));

const query = computed<MarketBrowseQuery | null>(() => {
  if (kind.value === "all") return {};
  if (kind.value === "stack") return { kind: "stack", ...(itemId.value === "" ? {} : { itemId: itemId.value }) };
  if (rangeInvalid.value || levelInvalid.value) return null;
  const parsedSlot = equipmentSlot.safeParse(slot.value);
  const parsedClass = classId.safeParse(classFilter.value);
  const parsedRarity = equipmentRarity.safeParse(rarity.value);
  return {
    kind: "equipment",
    ...(parsedSlot.success ? { slot: parsedSlot.data } : {}),
    ...(parsedClass.success ? { classId: parsedClass.data } : {}),
    ...(parsedRarity.success ? { rarity: parsedRarity.data } : {}),
    ...(minEnhancement.value === "" ? {} : { minEnhancement: Number(minEnhancement.value) }),
    ...(maxEnhancement.value === "" ? {} : { maxEnhancement: Number(maxEnhancement.value) }),
    ...(maxLevel.value === "" ? {} : { maxRequiredLevel: Number(maxLevel.value) }),
  };
});

async function load(): Promise<void> {
  const current = query.value;
  if (current === null) return;
  const mine = ++sequence;
  loading.value = true;
  failure.value = null;
  try {
    const page = await market.browse(current);
    if (mine !== sequence) return;
    listings.value = page.listings;
    nextCursor.value = page.nextCursor;
    loaded.value = true;
    now.value = Date.now();
  } catch (error) {
    if (mine === sequence) failure.value = describeError(error);
  } finally {
    if (mine === sequence) loading.value = false;
  }
}

async function loadMore(): Promise<void> {
  const current = query.value;
  const cursor = nextCursor.value;
  if (current === null || cursor === null || loadingMore.value) return;
  const mine = sequence;
  loadingMore.value = true;
  failure.value = null;
  try {
    const page = await market.browse({ ...current, cursor });
    if (mine !== sequence) return;
    const before = ledgerPages.value;
    const lastPageFull = ledgerRows.value.length === cardSize.value;
    const known = new Set(listings.value.map(({ id }) => id));
    listings.value = [...listings.value, ...page.listings.filter(({ id }) => !known.has(id))];
    if (lastPageFull && ledgerPages.value > before) ledgerPage.value = before + 1;
    nextCursor.value = page.nextCursor;
  } catch (error) {
    if (mine === sequence) failure.value = describeError(error);
  } finally {
    loadingMore.value = false;
  }
}

function schedule(): void {
  clearTimeout(timer);
  timer = setTimeout(() => void load(), 200);
}

watch([kind, itemId, slot, classFilter, rarity, minEnhancement, maxEnhancement, maxLevel], schedule);
onMounted(() => void load());
onBeforeUnmount(() => clearTimeout(timer));

function onLevel(event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  maxLevel.value = digitsOnly(event.target.value, 4);
  event.target.value = maxLevel.value;
}

function clearFilters(): void {
  itemId.value = "";
  slot.value = "";
  classFilter.value = "";
  rarity.value = "";
  minEnhancement.value = "";
  maxEnhancement.value = "";
  maxLevel.value = "";
}

function nameOf(listing: MarketBrowseListing): string {
  return itemPresentation(listing.equipment?.definitionId ?? listing.itemId ?? "").name;
}

// Compra
const selectedId = ref<string | null>(null);
const purchaseOpen = ref(false);
const selected = computed(() => listings.value.find(({ id }) => id === selectedId.value) ?? null);

function buy(listing: MarketBrowseListing): void {
  selectedId.value = listing.id;
  purchaseOpen.value = true;
}

function onDone(message: string): void {
  market.notice = message;
  void load();
}
const { cardSize } = useLedgerCapacity();
const { page: ledgerPage, totalPages: ledgerPages, pageItems: ledgerRows, resetPage } = useItemPagination(listings, cardSize);
watch(query, resetPage);
</script>

<template>
  <div class="grid gap-4">


    <div class="browse-tools">
      <FilterChips v-model="kind" :options="kinds" label="Tipo de anúncio" />
      <button type="button" class="ledger-filter" :aria-expanded="filtersOpen" @click="filtersOpen = !filtersOpen">{{ filtersOpen ? "Ver anúncios" : "Filtrar anúncios" }}</button>
    </div>
    <section v-show="filtersOpen" aria-label="Filtros" class="grid gap-3">

      <p v-if="kind === 'all'" class="text-sm text-ash">Escolha Materiais e itens para buscar um item ou Equipamentos para filtrar por classe, raridade e nível.</p>
      <div v-else-if="kind === 'stack'" class="filters">
        <label class="grid gap-1">
          <span class="text-sm text-ash">Item procurado</span>
          <select v-model="itemId" class="field select">
            <option value="">Todos os itens</option>
            <option v-for="id in stackItems" :key="id" :value="id">{{ itemPresentation(id).name }}</option>
          </select>
        </label>
      </div>

      <div v-else-if="kind === 'equipment'" class="filters">
        <label class="grid gap-1">
          <span class="text-sm text-ash">Espaço</span>
          <select v-model="slot" class="field select">
            <option value="">Todos</option>
            <option v-for="entry in equipmentSlot.options" :key="entry" :value="entry">{{ slotPresentation[entry].name }}</option>
          </select>
        </label>
        <label class="grid gap-1">
          <span class="text-sm text-ash">Classe</span>
          <select v-model="classFilter" class="field select">
            <option value="">Todas</option>
            <option v-for="entry in classId.options" :key="entry" :value="entry">{{ classPresentation[entry].name }}</option>
          </select>
        </label>
        <label class="grid gap-1">
          <span class="text-sm text-ash">Raridade</span>
          <select v-model="rarity" class="field select">
            <option value="">Todas</option>
            <option v-for="entry in equipmentRarity.options" :key="entry" :value="entry">{{ rarityPresentation[entry].name }}</option>
          </select>
        </label>
        <label class="grid gap-1">
          <span class="text-sm text-ash">Aprimoramento mínimo</span>
          <select v-model="minEnhancement" class="field select" :aria-invalid="rangeInvalid">
            <option value="">Qualquer</option>
            <option v-for="level in enhancementLevels" :key="level" :value="String(level)">+{{ level }}</option>
          </select>
        </label>
        <label class="grid gap-1">
          <span class="text-sm text-ash">Aprimoramento máximo</span>
          <select v-model="maxEnhancement" class="field select" :aria-invalid="rangeInvalid">
            <option value="">Qualquer</option>
            <option v-for="level in enhancementLevels" :key="level" :value="String(level)">+{{ level }}</option>
          </select>
        </label>
        <label class="grid gap-1">
          <span class="text-sm text-ash">Nível exigido, no máximo</span>
          <input
            class="field"
            type="text"
            inputmode="numeric"
            autocomplete="off"
            :value="maxLevel"
            :aria-invalid="levelInvalid"
            @input="onLevel"
          >
        </label>
        <p v-if="rangeInvalid" role="alert" class="basis-full text-sm text-ember">O aprimoramento mínimo não pode superar o máximo.</p>
        <p v-if="levelInvalid" role="alert" class="basis-full text-sm text-ember">Informe um nível de 1 a 1.000.</p>
      </div>

      <div v-if="kind !== 'all'">
        <button type="button" class="btn btn-secondary pixel-frame" @click="clearFilters">Limpar filtros</button>
      </div>
    </section>

    <p v-if="failure" role="alert" class="flex flex-wrap items-center gap-3 text-ember">
      {{ failure }}
      <button type="button" class="btn btn-secondary pixel-frame" @click="load">Tentar de novo</button>
    </p>
    <p v-else-if="!loaded" role="status" class="text-ash">Consultando os anúncios…</p>

    <template v-else-if="!filtersOpen">
      <p v-if="listings.length === 0" class="text-ash" data-testid="browse-empty">
        Nenhum anúncio à venda com esses filtros.
      </p>
      <ul v-else class="ledger-cards grid gap-2" aria-label="Anúncios à venda" :aria-busy="loading">
        <li v-for="listing in ledgerRows" :key="listing.id" class="row pixel-frame" :class="{ own: listing.own }" :data-listing="listing.id">
          <div class="min-w-0 flex-[1_1_14rem]">
            <MarketItem :item-id="listing.itemId" :equipment="listing.equipment" detailed />
          </div>
          <div class="min-w-0 flex-[1_1_9rem] text-sm">
            <p class="font-bold text-gold" data-testid="unit-price">
              {{ gold(listing.unitPriceGold) }} <span class="sr-only">de ouro</span><PixelIcon name="coin" :size="12" class="ml-0.5 inline" />
              <span class="font-normal text-ash">{{ listing.kind === "stack" ? " cada" : "" }}</span>
            </p>
            <p v-if="listing.kind === 'stack'" class="text-ash">Restam {{ gold(listing.quantityRemaining) }} de {{ gold(listing.quantityListed) }}</p>
            <p class="text-ash wrap-anywhere">Vendedor: <span class="text-bone">{{ listing.seller.username }}</span></p>
            <p class="text-ash">{{ formatRemaining(listing.expiresAt, now) }}</p>
            <p v-if="listing.own" class="own-tag" data-testid="own-tag">Seu anúncio</p>
          </div>
          <button
            type="button"
            class="btn btn-primary pixel-frame buy"
            :disabled="listing.own"
            aria-haspopup="dialog"
            :aria-label="`Comprar: ${nameOf(listing)}${listing.own ? ' (seu anúncio)' : ''}`"
            @click="buy(listing)"
          >
            Comprar
          </button>
        </li>
      </ul>
      <ItemPagination v-model:page="ledgerPage" :total-pages="ledgerPages" label="Páginas: Anúncios à venda" />
      <div v-if="nextCursor !== null && ledgerPage === ledgerPages" class="flex justify-center">
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="loadingMore" @click="loadMore">
          {{ loadingMore ? "Carregando…" : "Carregar mais" }}
        </button>
      </div>
    </template>

    <MarketPurchaseDialog v-model:open="purchaseOpen" :listing="selected" @stale="load" @done="onDone" />
  </div>
</template>

<style scoped>
.browse-tools { display:flex; align-items:center; flex-wrap:wrap; gap:.25rem .75rem; }
.browse-tools :deep([role="radiogroup"]) { gap:.25rem; }
.browse-tools :deep(.chip) { padding:0 .45rem; font-size:.875rem; min-height:2rem; }

.filters {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 8rem), 1fr));
  gap: 0.75rem;
}

.select {
  padding-right: 0.5rem;
}

.row {
  --frame-fill: var(--color-slate);
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.5rem 1rem;
  padding: 0.75rem;
}

.row.own {
  --frame-line: var(--color-gold);
}

.own-tag {
  display: inline-block;
  margin-top: 0.25rem;
  padding: 0 0.5rem;
  border: 1px solid var(--color-gold);
  color: var(--color-gold-bright);
  font-weight: 700;
}

.buy {
  flex: 1 1 100%;
}

@media (width >= 48rem) {
  .buy {
    flex: 0 0 auto;
    align-self: center;
  }
}
.ledger-filter { min-height: 2.25rem; color: var(--color-gold); justify-self: start; font-weight: 700; text-decoration: underline; text-underline-offset: .2em; }
@media (max-width: 40rem) { section :deep([role="radiogroup"]) { display:grid; grid-template-columns:auto 1fr 1fr; gap:.25rem; } section :deep(.chip) { justify-content:center; padding:0 .35rem; font-size:.875rem; } section[aria-label="Filtros"] { gap:.35rem; } .filters { display:grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap:.35rem .5rem; } .filters > * { min-width:0; } .filters .field { width:100%; } .filters [role="alert"] {grid-column:1 / -1;} }
</style>
