<script setup lang="ts">
import { computed, ref } from "vue";
import PixelIcon from "../components/PixelIcon.vue";
import { itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import ItemDialog, { type InventoryEntry } from "../dialogs/ItemDialog.vue";
import { formatDecimal, formatModifier } from "../format";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";

const inventory = useInventoryStore();
const roster = useRosterStore();

const filters = [
  { id: "all", label: "Tudo" },
  { id: "equipment", label: "Equipamentos" },
  { id: "material", label: "Materiais" },
  { id: "consumable", label: "Consumíveis" },
] as const;
type FilterId = (typeof filters)[number]["id"];
const filter = ref<FilterId>("all");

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

const visible = computed(() => entries.value.filter((entry) => filter.value === "all" || category(entry) === filter.value));

function ownerName(characterId: string): string {
  return roster.find(characterId)?.name ?? "outro personagem";
}

function describe(entry: InventoryEntry) {
  if (entry.kind === "stack") {
    const presentation = itemPresentation(entry.stack.itemId);
    return { ...presentation, detail: `${formatDecimal(entry.stack.quantity)} unidades`, equipped: false, modifiers: "", rarity: null };
  }
  if (entry.kind === "unavailable") {
    const holder = entry.item.equipped;
    return {
      name: "Item indisponível", icon: "ingot" as const,
      detail: holder === null ? "Fora do catálogo atual" : `Com ${ownerName(holder.characterId)}`, equipped: holder !== null,
      modifiers: "", rarity: null,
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
  };
}

const selected = ref<InventoryEntry | null>(null);
const dialogOpen = ref(false);

function openEntry(entry: InventoryEntry): void {
  selected.value = entry;
  dialogOpen.value = true;
}
</script>

<template>
  <div class="mx-auto max-w-5xl">
    <p v-if="inventory.inventory === null" class="text-ash">Carregando o inventário…</p>

    <template v-else>
      <p class="max-w-[60ch] text-ash">Itens e ouro são da conta e servem a qualquer personagem que cumpra os requisitos.</p>

      <div role="radiogroup" aria-label="Filtrar itens" class="filters mt-5 flex flex-wrap gap-2">
        <label v-for="option in filters" :key="option.id" class="chip" :class="{ active: filter === option.id }">
          <input v-model="filter" class="sr-only" type="radio" name="inventory-filter" :value="option.id">
          {{ option.label }}
        </label>
      </div>

      <ul v-if="visible.length" class="grid mt-5 grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2.5">
        <li v-for="entry in visible" :key="entry.key">
          <button
            type="button"
            class="tile pixel-frame flex h-full w-full flex-col items-start gap-2 p-3 text-left"
            :class="{ equipped: describe(entry).equipped }"
            @click="openEntry(entry)"
          >
            <span class="grid size-14 place-items-center bg-ink text-parchment" aria-hidden="true">
              <PixelIcon :name="describe(entry).icon" :size="36" />
            </span>
            <span class="font-bold leading-tight text-parchment">{{ describe(entry).name }}</span>
            <span v-if="describe(entry).rarity" class="text-sm font-bold leading-tight" :class="describe(entry).rarity?.className">
              {{ describe(entry).rarity?.name }}
            </span>
            <span v-if="describe(entry).modifiers" class="text-sm leading-tight text-moss">{{ describe(entry).modifiers }}</span>
            <span class="mt-auto text-sm text-ash">{{ describe(entry).detail }}</span>
          </button>
        </li>
      </ul>
      <div v-else-if="entries.length === 0" class="mt-8 max-w-[48ch]">
        <h2 class="text-heading">Inventário vazio</h2>
        <p class="mt-2 text-ash">Ouro, materiais e equipamentos chegam com as recompensas das atividades da equipe.</p>
      </div>
      <p v-else class="mt-6 text-ash">Nenhum item nesta categoria.</p>
    </template>

    <ItemDialog v-model:open="dialogOpen" :entry="selected" />
  </div>
</template>

<style scoped>
.chip {
  display: inline-flex;
  min-height: 2.5rem;
  align-items: center;
  padding: 0 0.875rem;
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

.tile {
  --frame-fill: var(--color-slate);
  min-height: 9.5rem;
}

.tile.equipped {
  --frame-fill: var(--color-crypt);
}

.tile:hover {
  --frame-line: var(--color-gold);
}
</style>
