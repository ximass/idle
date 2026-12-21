<script setup lang="ts">
import { useLedgerCapacity } from "../../composables/useLedgerCapacity";
import { computed, onMounted, ref, watch } from "vue";
import { characterClassName, itemPresentation } from "../../content/labels";
import MarketListingDialog, { type ListingTarget } from "../../dialogs/MarketListingDialog.vue";
import { formatDecimal } from "../../format";
import { asMarketEquipment } from "../../market";
import { useInventoryStore } from "../../stores/inventory";
import { useMarketStore } from "../../stores/market";
import { useRosterStore } from "../../stores/roster";
import { useItemPagination } from "../../composables/useItemPagination";
import ItemPagination from "../ItemPagination.vue";
import FilterChips from "../FilterChips.vue";
import MarketItem from "./MarketItem.vue";
import ItemArtIcon from "../ItemArtIcon.vue";

/**
 * Vender: escolha de um item do inventário para anunciar. Equipados não podem ser anunciados (D-326) e a conta só tem um
 * anúncio por item empilhável (D-324). O anúncio nasce no diálogo de criação.
 */
const emit = defineEmits<{ created: [] }>();

const inventory = useInventoryStore();
const market = useMarketStore();
const roster = useRosterStore();

const filters = [
  { id: "all", label: "Tudo" },
  { id: "equipment", label: "Equipamentos" },
  { id: "material", label: "Materiais" },
  { id: "consumable", label: "Consumíveis" },
] as const;
type FilterId = (typeof filters)[number]["id"];
const filter = ref<FilterId>("all");

const query = ref("");
const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("pt-BR").trim();
const needle = computed(() => fold(query.value));

const target = ref<ListingTarget | null>(null);
const dialogOpen = ref(false);

onMounted(() => {
  void market.loadMine().catch(() => undefined);
});

const stacks = computed(() => (inventory.inventory?.stacks ?? []).flatMap((stack) => {
  const presentation = itemPresentation(stack.itemId);
  if ((filter.value !== "all" && filter.value !== presentation.kind) || !fold(presentation.name).includes(needle.value)) return [];
  return [{ ...presentation, itemId: stack.itemId, quantity: stack.quantity, listed: market.openStackItems.has(stack.itemId) }];
}).toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR")));

const equipment = computed(() => (filter.value === "all" || filter.value === "equipment" ? inventory.inventory?.equipment ?? [] : [])
  .filter((item) => fold(itemPresentation(item.definitionId).name).includes(needle.value))
  .map((item) => ({ item, holder: item.equipped === null ? null : characterClassName(roster.find(item.equipped.characterId)) ?? "outro personagem" }))
  // O mais recente primeiro (UUID v7); livres antes dos equipados.
  .toSorted((a, b) => Number(a.holder !== null) - Number(b.holder !== null) || b.item.id.localeCompare(a.item.id)));

// Os dois grupos dividem o mesmo orçamento de linhas por página.
const entries = computed(() => [
  ...equipment.value.map((entry) => ({ type: "equipment" as const, entry })),
  ...stacks.value.map((entry) => ({ type: "stack" as const, entry })),
]);
const { page, totalPages, pageItems, resetPage } = useItemPagination(entries, useLedgerCapacity().cardSize);
const visibleEquipment = computed(() => pageItems.value.flatMap((row) => row.type === "equipment" ? [row.entry] : []));
const visibleStacks = computed(() => pageItems.value.flatMap((row) => row.type === "stack" ? [row.entry] : []));
watch([filter, needle], resetPage);

const empty = computed(() => inventory.inventory !== null && stacks.value.length === 0 && equipment.value.length === 0);

function announceStack(itemId: string): void {
  target.value = { kind: "stack", itemId };
  dialogOpen.value = true;
}

function announceEquipment(equipmentId: string): void {
  target.value = { kind: "equipment", equipmentId };
  dialogOpen.value = true;
}
</script>

<template>
  <div class="grid gap-4">


    <div class="sell-tools">
      <input v-model="query" type="search" aria-label="Buscar no inventário" placeholder="Buscar no inventário…" class="field w-full">
      <FilterChips v-model="filter" :options="filters" label="Filtrar itens para vender" />
    </div>

    <p v-if="inventory.inventory === null" role="status" class="text-ash">Carregando o inventário…</p>
    <p v-else-if="empty" class="text-ash">Nenhum item corresponde ao filtro.</p>

    <template v-else>
      <section v-if="visibleEquipment.length" aria-labelledby="sell-equipment-title">
        <h3 id="sell-equipment-title" class="text-heading">Equipamentos</h3>
        <ul class="ledger-cards mt-2 grid gap-2" aria-label="Equipamentos do inventário">
          <li v-for="entry in visibleEquipment" :key="entry.item.id" class="row pixel-frame" :class="{ disabled: entry.holder !== null }">
            <div class="min-w-0 flex-[1_1_14rem]">
              <MarketItem :item-id="null" :equipment="asMarketEquipment(entry.item)" detailed />
              <p v-if="entry.holder !== null" class="mt-1 text-sm text-gold" data-testid="equipped-hint">
                Equipado por {{ entry.holder }}. Desequipe antes de anunciar.
              </p>
            </div>
            <button
              type="button"
              class="btn btn-primary pixel-frame action"
              :disabled="entry.holder !== null"
              aria-haspopup="dialog"
              :aria-label="`Anunciar: ${itemPresentation(entry.item.definitionId).name}${entry.item.enhancementLevel > 0 ? ` +${entry.item.enhancementLevel}` : ''}`"
              @click="announceEquipment(entry.item.id)"
            >
              Anunciar
            </button>
          </li>
        </ul>
      </section>

      <section v-if="visibleStacks.length" aria-labelledby="sell-stacks-title">
        <h3 id="sell-stacks-title" class="text-heading">Materiais e consumíveis</h3>
        <ul class="ledger-cards mt-2 grid gap-2" aria-label="Itens empilháveis do inventário">
          <li v-for="stack in visibleStacks" :key="stack.itemId" class="row pixel-frame">
            <div class="flex min-w-0 flex-[1_1_14rem] gap-3">
              <span class="tile-icon grid size-12 shrink-0 place-items-center text-parchment" aria-hidden="true">
                <ItemArtIcon :definition-id="stack.itemId" :fallback="stack.icon" />
              </span>
              <div class="min-w-0">
                <p class="font-bold text-parchment wrap-anywhere">{{ stack.name }}</p>
                <p class="text-sm text-ash">{{ formatDecimal(stack.quantity) }} unidades</p>
                <p v-if="stack.listed" class="mt-1 text-sm text-gold" data-testid="listed-hint">
                  Você já tem um anúncio deste item. Cancele ou recolha o anúncio atual em Meus anúncios para anunciar de novo.
                </p>
              </div>
            </div>
            <button
              type="button"
              class="btn btn-primary pixel-frame action"
              :disabled="stack.listed"
              aria-haspopup="dialog"
              :aria-label="`Anunciar: ${stack.name}`"
              @click="announceStack(stack.itemId)"
            >
              Anunciar
            </button>
          </li>
        </ul>
      </section>
      <ItemPagination v-model:page="page" :total-pages="totalPages" label="Paginação dos itens para vender" />
    </template>

    <MarketListingDialog v-model:open="dialogOpen" :target="target" @created="emit('created')" />
  </div>
</template>

<style scoped>
.sell-tools { display:grid; gap:.35rem; }
.sell-tools :deep([role="radiogroup"]) { display:flex; flex-wrap:nowrap; gap:.2rem; }
.sell-tools :deep(.chip) { justify-content:center; padding:0 .25rem; font-size:.8125rem; min-height:2rem; }
@media(min-width:48rem) { .sell-tools { display:flex; align-items:center; gap:.75rem; } .sell-tools .field { max-width:18rem; } .sell-tools :deep(.chip) { padding:0 .75rem; font-size:1rem; } }

.row {
  --frame-fill: var(--color-slate);
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.5rem 1rem;
  padding: 0.75rem;
}

.row.disabled {
  --frame-fill: var(--color-crypt);
}

.tile-icon {
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.action {
  flex: 1 1 100%;
}

@media (width >= 48rem) {
  .action {
    flex: 0 0 auto;
    align-self: center;
  }
}
</style>
