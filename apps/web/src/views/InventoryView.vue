<script setup lang="ts">
import { equipmentRarity, type EquipmentRarity } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import EnhancementTag from "../components/EnhancementTag.vue";
import ItemArtIcon from "../components/ItemArtIcon.vue";
import ItemPagination from "../components/ItemPagination.vue";
import { useLedgerCapacity } from "../composables/useLedgerCapacity";
import { useItemPagination } from "../composables/useItemPagination";
import PixelIcon from "../components/PixelIcon.vue";
import { characterClassName, itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import ItemDialog, { type InventoryEntry } from "../dialogs/ItemDialog.vue";
import { formatDecimal, formatModifier } from "../format";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";

const inventory = useInventoryStore();
const roster = useRosterStore();

const filters = [
  { id: "all", label: "Tudo", icon: "bag" },
  { id: "equipment", label: "Equipamentos", icon: "sword" },
  { id: "material", label: "Materiais", icon: "ingot" },
  { id: "consumable", label: "Consumíveis", icon: "potion" },
] as const;
type FilterId = (typeof filters)[number]["id"];
const filter = ref<FilterId>("all");
const rarityFilter = ref<EquipmentRarity | "all">("all");
const sortOrder = ref<"recent" | "rarity">("recent");
const query = ref("");
function normalizeName(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("pt-BR");
}
function clearFilters(): void {
  query.value = "";
  filter.value = "all";
  rarityFilter.value = "all";
}
const rarities = equipmentRarity.options;

const entries = computed<InventoryEntry[]>(() => {
  const stock = inventory.inventory;
  if (stock === null) return [];
  const equipment = stock.equipment.map((item): InventoryEntry => ({ kind: "equipment", key: item.id, item }));
  const stacks = stock.stacks.map((stack): InventoryEntry => ({ kind: "stack", key: stack.itemId, stack }));
  const unavailable = stock.unavailableEquipment.map((item): InventoryEntry => ({ kind: "unavailable", key: item.id, item }));
  return [...equipment, ...unavailable, ...stacks];
});

function category(entry: InventoryEntry): FilterId {
  return entry.kind === "equipment" || entry.kind === "unavailable" ? "equipment" : itemPresentation(entry.stack.itemId).kind;
}

const visible = computed(() => {
  const order = sortOrder.value;
  const term = normalizeName(query.value);
  return entries.value.filter((entry) => {
    const matchesCategory = filter.value === "all" || category(entry) === filter.value;
    const matchesRarity = rarityFilter.value === "all"
      || (entry.kind !== "stack" && entry.item.rarity === rarityFilter.value);
    if (!matchesCategory || !matchesRarity) return false;
    if (!term) return true;
    const name = entry.kind === "unavailable" ? "Item indisponível"
      : itemPresentation(entry.kind === "equipment" ? entry.item.definitionId : entry.stack.itemId).name;
    return normalizeName(name).includes(term);
  }).sort((a, b) => {
    // Pilhas não registram obtenções individuais. Preserve sua ordem depois dos equipamentos.
    if (a.kind === "stack") return b.kind === "stack" ? 0 : 1;
    if (b.kind === "stack") return -1;
    const rarityDifference = rarities.indexOf(b.item.rarity) - rarities.indexOf(a.item.rarity);
    if (order === "rarity" && rarityDifference !== 0) return rarityDifference;
    // O UUID v7 é atribuído pelo servidor ao conceder o equipamento.
    return b.item.id.localeCompare(a.item.id);
  });
});

function ownerName(characterId: string): string {
  return characterClassName(roster.find(characterId)) ?? "outro personagem";
}

function summarizeItem(entry: InventoryEntry) {
  if (entry.kind === "stack") {
    const presentation = itemPresentation(entry.stack.itemId);
    const quantity = formatDecimal(entry.stack.quantity);
    return { ...presentation, quantity, detail: `${quantity} unidades`, equipped: false, modifiers: "", rarity: null, enhancement: 0 };
  }
  if (entry.kind === "unavailable") {
    const holder = entry.item.equipped;
    return {
      name: "Item indisponível", icon: "ingot" as const,
      detail: holder === null ? "Fora do catálogo atual" : `Com ${ownerName(holder.characterId)}`, equipped: holder !== null,
      modifiers: "", rarity: rarityPresentation[entry.item.rarity], enhancement: entry.item.enhancementLevel, quantity: null,
    };
  }
  const presentation = itemPresentation(entry.item.definitionId);
  const owner = entry.item.equipped;
  return {
    ...presentation,
    detail: owner === null ? `${slotPresentation[entry.item.slot].name}, livre` : `Com ${ownerName(owner.characterId)}`,
    equipped: owner !== null,
    modifiers: entry.item.modifiers.map(formatModifier).join(", "),
    rarity: rarityPresentation[entry.item.rarity],
    enhancement: entry.item.enhancementLevel,
    quantity: null,
  };
}

const { page, totalPages, pageItems, resetPage } = useItemPagination(visible, useLedgerCapacity().bagSize);
watch([filter, rarityFilter, sortOrder, query], resetPage);
const slots = computed(() => pageItems.value.map((entry) => ({ entry, summary: summarizeItem(entry) })));

const selected = ref<InventoryEntry | null>(null);
const dialogOpen = ref(false);

function openEntry(entry: InventoryEntry): void {
  selected.value = entry;
  dialogOpen.value = true;
}
</script>

<template>
  <div class="bag-layout mx-auto max-w-5xl">
    <p v-if="inventory.inventory === null" class="text-ash">Carregando o inventário…</p>

    <template v-else>
      <input v-if="entries.length" v-model="query" type="search" aria-label="Buscar item na bolsa"
        placeholder="Buscar item pelo nome…" class="bag-search inventory-select">

      <div role="radiogroup" aria-label="Filtrar itens" class="filters mt-4 flex flex-wrap gap-2">
        <label v-for="option in filters" :key="option.id" class="chip" :class="{ active: filter === option.id }">
          <input v-model="filter" class="sr-only" type="radio" name="inventory-filter" :value="option.id">
          <PixelIcon :name="option.icon" :size="12" />
          {{ option.label }}
        </label>
      </div>

      <div class="bag-tools mt-3 flex flex-wrap items-end gap-x-4 gap-y-2">
        <label class="flex max-w-full flex-col gap-1">
          <span class="text-sm leading-tight text-ash">Raridade</span>
          <select v-model="rarityFilter" class="inventory-select">
            <option value="all">Todas as raridades</option>
            <option v-for="rarity in rarities" :key="rarity" :value="rarity">
              {{ rarityPresentation[rarity].name }}
            </option>
          </select>
        </label>
        <label class="flex max-w-full flex-col gap-1">
          <span class="text-sm leading-tight text-ash">Ordenar equipamentos</span>
          <select v-model="sortOrder" class="inventory-select">
            <option value="recent">Mais recentes</option>
            <option value="rarity">Maior raridade</option>
          </select>
        </label>
        <p class="results-count" role="status">{{ visible.length }} {{ visible.length === 1 ? "item encontrado" : "itens encontrados" }}</p>
      </div>

      <ul v-if="slots.length" class="bag-grid mt-3" aria-label="Itens na bolsa">
        <li v-for="{ entry, summary } in slots" :key="entry.key" class="min-w-0">
          <button
            type="button"
            class="tile pixel-frame"
            :class="{ equipped: summary.equipped, 'has-rarity': entry.kind !== 'stack' }"
            :style="entry.kind === 'stack' ? undefined : { '--tile-rarity': `var(--color-rarity-${entry.item.rarity})` }"
            aria-haspopup="dialog"
            @click="openEntry(entry)"
          >
            <span class="slot-icon" aria-hidden="true">
              <ItemArtIcon :definition-id="entry.kind === 'equipment' ? entry.item.definitionId : entry.kind === 'stack' ? entry.stack.itemId : null" :fallback="summary.icon" />
            </span>
            <span class="slot-name">{{ summary.name }} <EnhancementTag :level="summary.enhancement" /></span>
            <span v-if="summary.rarity" class="slot-rarity" :class="summary.rarity.className">
              {{ summary.rarity.name }}
            </span>
            <span v-if="summary.modifiers" class="sr-only">{{ summary.modifiers }}</span>
            <span class="sr-only">{{ summary.detail }}</span>
            <span v-if="summary.quantity !== null" class="slot-mark" aria-hidden="true">×{{ summary.quantity }}</span>
            <span v-else-if="summary.equipped" class="slot-mark equipped-mark" aria-hidden="true">Equipado</span>
          </button>
        </li>
      </ul>
      <div v-else-if="entries.length === 0" class="mt-8 max-w-[48ch]">
        <h2 class="text-heading">Inventário vazio</h2>
        <p class="mt-2 text-ash">Ouro, materiais e equipamentos chegam com as recompensas das atividades da equipe.</p>
      </div>
      <div v-else class="mt-4 text-ash">
        <p>Nenhum item corresponde aos filtros selecionados.</p>
        <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="clearFilters">Limpar filtros</button>
      </div>
      <ItemPagination v-model:page="page" :total-pages="totalPages" label="Paginação da bolsa" />
    </template>

    <ItemDialog v-model:open="dialogOpen" :entry="selected" />
  </div>
</template>

<style scoped>
.bag-search { width: min(100%, 24rem); }
.inventory-select {
  max-width: 100%;
  min-height: 2.5rem;
  padding: 0 0.75rem;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-slate);
  color: var(--color-parchment);
}

.inventory-select:focus-visible {
  outline: 2px solid var(--color-gold-bright);
  outline-offset: 2px;
}

.chip {
  display: inline-flex;
  min-height: 2.5rem;
  align-items: center;
  gap: 0.375rem;
  padding: 0 0.625rem;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-ash);
  font-weight: 700;
  cursor: pointer;
}

.chip:hover {
  color: var(--color-bone);
}

.chip.active {
  border-color: var(--color-gold);
  background: var(--color-slate);
  color: var(--color-parchment);
}

.chip:has(:focus-visible) {
  outline: 2px solid var(--color-gold-bright);
  outline-offset: 2px;
}

.results-count {
  margin-inline-start: auto;
  padding-block: 0.35rem;
  color: var(--color-ash);
  font-size: 0.875rem;
}

.bag-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 5.25rem), 1fr));
  gap: 0.5rem;
}

@media (width >= 48rem) {
  .bag-grid { grid-template-columns: repeat(auto-fill, minmax(6.5rem, 1fr)); }
}

.tile {
  --tile-base: var(--color-slate);
  --frame-fill: var(--tile-base);
  display: flex;
  width: 100%;
  height: 100%;
  min-height: 6.375rem;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  padding: 0.55rem 0.25rem 0.45rem;
  text-align: center;
}

.slot-icon {
  display: grid;
  width: 2.125rem;
  height: 2.125rem;
  place-items: center;
  background: var(--color-ink);
  color: var(--color-parchment);
}

.slot-name {
  overflow-wrap: anywhere;
  color: var(--color-parchment);
  font-size: 0.9rem;
  font-weight: 700;
  line-height: 1.04;
}

@media (width <= 22.5rem) {
  .slot-name { font-size: 0.85rem; }
}

.slot-rarity, .slot-mark {
  overflow-wrap: anywhere;
  font-size: 0.72rem;
  font-weight: 700;
  line-height: 1.1;
}

.slot-mark {
  max-width: 100%;
  margin-block-start: auto;
  padding: 0.125rem 0.25rem;
  background: var(--color-ink);
  color: var(--color-bone);
  font-variant-numeric: tabular-nums;
}

.equipped-mark { color: var(--color-moss); }

.tile.equipped {
  --tile-base: var(--color-crypt);
}

.tile:hover {
  --frame-line: var(--color-gold);
}

.tile.has-rarity {
  --frame-line: var(--tile-rarity);
  --frame-fill: color-mix(in srgb, var(--tile-rarity) 12%, var(--tile-base));
  --frame-width: 2px;
}

.tile.has-rarity:hover {
  --frame-fill: color-mix(in srgb, var(--tile-rarity) 20%, var(--tile-base));
}

.tile:focus-visible {
  --frame-line: var(--color-gold-bright);
  --frame-width: 3px;
}
.bag-layout .filters { margin-top: .4rem; gap: .25rem; }
.bag-layout .bag-tools { margin-top: .4rem; gap: .35rem; }
.bag-layout .inventory-select { min-height: 2.25rem; padding-inline: .3rem; }
.bag-layout .chip { min-height: 2.25rem; padding-inline: .4rem; }
.bag-grid { margin-top: .5rem; }
.tile { min-height: 5.7rem; padding: .28rem .18rem; }
@media (max-width: 30rem) {
  .bag-layout .filters { display: grid; grid-template-columns: repeat(2, 1fr); }
  .bag-tools { display: grid; grid-template-columns: 1fr 1fr; }
  .bag-tools .results-count { grid-column: 1 / -1; margin: 0; padding: 0; }
}
</style>
