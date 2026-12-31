<script setup lang="ts">
import { useFittingRows } from "../../composables/useFittingRows";
import { classId, type EquipmentInstance } from "@medieval-rpg/contracts";
import { computed, onMounted, ref, watch } from "vue";
import { classPresentation, characterClassName, itemPresentation, rarityPresentation, slotPresentation } from "../../content/labels";
import MarketListingDialog, { type ListingTarget } from "../../dialogs/MarketListingDialog.vue";
import { formatDecimal, formatModifier } from "../../format";
import { useInventoryStore } from "../../stores/inventory";
import { useMarketStore } from "../../stores/market";
import { useRosterStore } from "../../stores/roster";
import { useItemPagination } from "../../composables/useItemPagination";
import ItemPagination from "../ItemPagination.vue";
import FilterChips from "../FilterChips.vue";
import ItemRowText from "../ItemRowText.vue";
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
const list = ref<HTMLElement | null>(null);
const { page, totalPages, pageItems, resetPage } = useItemPagination(entries, useFittingRows(list));
const visibleEquipment = computed(() => pageItems.value.flatMap((row) => row.type === "equipment" ? [row.entry] : []));
const visibleStacks = computed(() => pageItems.value.flatMap((row) => row.type === "stack" ? [row.entry] : []));
watch([filter, needle], resetPage);

const empty = computed(() => inventory.inventory !== null && stacks.value.length === 0 && equipment.value.length === 0);

function details(item: EquipmentInstance): string {
  const classes = classId.options.every((id) => item.classes.includes(id))
    ? "Todas as classes" : item.classes.map((id) => classPresentation[id].name).join(", ");
  return `${slotPresentation[item.slot].name}, nível ${item.minimumLevel}+, ${classes}`;
}

function modifiers(item: EquipmentInstance): string {
  return item.modifiers.map(formatModifier).join(", ") || "Sem bônus de atributos.";
}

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
      <!-- Os dois grupos fluem na mesma grade; os títulos ficam só para leitores de tela. -->
      <div ref="list" class="sell-grid">
        <section v-if="visibleEquipment.length" class="contents" aria-labelledby="sell-equipment-title">
          <h3 id="sell-equipment-title" class="sr-only">Equipamentos</h3>
          <ul class="ledger-cards contents-list" aria-label="Equipamentos do inventário">
            <li v-for="entry in visibleEquipment" :key="entry.item.id" class="row pixel-frame" :class="{ disabled: entry.holder !== null }">
              <span class="tile-icon size-9 shrink-0 place-items-center text-parchment" aria-hidden="true">
                <ItemArtIcon :definition-id="entry.item.definitionId" :fallback="itemPresentation(entry.item.definitionId).icon" :size="36" />
              </span>
              <ItemRowText
                :name="itemPresentation(entry.item.definitionId).name"
                :level="entry.item.enhancementLevel"
                :rarity="rarityPresentation[entry.item.rarity]"
                :meta="entry.holder === null ? details(entry.item) : `equipado por ${entry.holder}`"
                :extra="entry.holder === null ? modifiers(entry.item) : 'Desequipe antes de anunciar.'"
                :tone="entry.holder === null ? 'moss' : 'gold'"
                :extra-testid="entry.holder === null ? undefined : 'equipped-hint'"
              />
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

        <section v-if="visibleStacks.length" class="contents" aria-labelledby="sell-stacks-title">
          <h3 id="sell-stacks-title" class="sr-only">Materiais e consumíveis</h3>
          <ul class="ledger-cards contents-list" aria-label="Itens empilháveis do inventário">
            <li v-for="stack in visibleStacks" :key="stack.itemId" class="row pixel-frame">
              <span class="tile-icon size-9 shrink-0 place-items-center text-parchment" aria-hidden="true">
                <ItemArtIcon :definition-id="stack.itemId" :fallback="stack.icon" />
              </span>
              <span class="stack-text">
                <span class="clip font-bold text-parchment" :title="stack.name">{{ stack.name }}</span>
                <span class="clip text-ash">{{ formatDecimal(stack.quantity) }} unidades</span>
                <span v-if="stack.listed" class="clip text-gold" title="Você já tem um anúncio deste item. Cancele ou recolha o anúncio atual em Meus anúncios para anunciar de novo." data-testid="listed-hint">
                  Cancele ou recolha o anúncio.
                </span>
              </span>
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
      </div>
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

.sell-grid { display: grid; gap: .25rem; grid-template-columns: minmax(0, 1fr); }
@media (width >= 64rem) { .sell-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
/* A grade é do contêiner; as listas mantêm o nome acessível sem criar caixa própria. */
.sell-grid ul.contents-list { display: contents; }

.row {
  --frame-fill: var(--color-slate);
  display: flex;
  min-width: 0;
  height: 3.25rem;
  align-items: center;
  gap: 0.5rem;
  padding: 0 0.5rem;
}

.row.disabled {
  --frame-fill: var(--color-crypt);
}

.tile-icon {
  display: none;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}
@media (width >= 25rem) { .tile-icon { display: grid; } }

.stack-text { display: flex; min-width: 0; flex: 1; flex-direction: column; justify-content: center; font-size: .78rem; line-height: 1rem; }
.stack-text > :first-child { font-size: .9375rem; }
.clip { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.action { flex: none; min-height: 2.5rem; padding: .2rem .45rem; font-size: .8125rem; }
:deep(.item-pagination) { flex-wrap: nowrap; gap: .35rem; }
:deep(nav.item-pagination button) { min-height: 2.5rem; }
</style>
