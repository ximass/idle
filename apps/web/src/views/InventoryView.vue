<script setup lang="ts">
import { equipmentRarity, type EquipmentRarity } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import EnhancementTag from "../components/EnhancementTag.vue";
import PixelIcon from "../components/PixelIcon.vue";
import { characterClassName, itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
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
const rarityFilter = ref<EquipmentRarity | "all">("all");
const sortOrder = ref<"recent" | "rarity">("recent");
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
  return entries.value.filter((entry) => {
    const matchesCategory = filter.value === "all" || category(entry) === filter.value;
    const matchesRarity = rarityFilter.value === "all"
      || (entry.kind !== "stack" && entry.item.rarity === rarityFilter.value);
    return matchesCategory && matchesRarity;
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

function describe(entry: InventoryEntry) {
  if (entry.kind === "stack") {
    const presentation = itemPresentation(entry.stack.itemId);
    return { ...presentation, detail: `${formatDecimal(entry.stack.quantity)} unidades`, equipped: false, modifiers: "", rarity: null, enhancement: 0 };
  }
  if (entry.kind === "unavailable") {
    const holder = entry.item.equipped;
    return {
      name: "Item indisponível", icon: "ingot" as const,
      detail: holder === null ? "Fora do catálogo atual" : `Com ${ownerName(holder.characterId)}`, equipped: holder !== null,
      modifiers: "", rarity: rarityPresentation[entry.item.rarity], enhancement: entry.item.enhancementLevel,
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

      <div class="mt-3 flex flex-wrap gap-x-5 gap-y-2">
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
      </div>

      <ul v-if="visible.length" class="grid mt-5 grid-cols-[repeat(auto-fill,minmax(8.5rem,1fr))] gap-2.5">
        <li v-for="entry in visible" :key="entry.key">
          <button
            type="button"
            class="tile pixel-frame flex h-full w-full flex-col items-start gap-2 p-3 text-left"
            :class="{ equipped: describe(entry).equipped, 'has-rarity': entry.kind !== 'stack' }"
            :style="entry.kind === 'stack' ? undefined : { '--tile-rarity': `var(--color-rarity-${entry.item.rarity})` }"
            @click="openEntry(entry)"
          >
            <span class="grid size-14 place-items-center bg-ink text-parchment" aria-hidden="true">
              <PixelIcon :name="describe(entry).icon" :size="36" />
            </span>
            <span class="font-bold leading-tight text-parchment">{{ describe(entry).name }} <EnhancementTag :level="describe(entry).enhancement" /></span>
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
      <p v-else class="mt-6 text-ash">Nenhum item corresponde aos filtros selecionados.</p>
    </template>

    <ItemDialog v-model:open="dialogOpen" :entry="selected" />
  </div>
</template>

<style scoped>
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
  --tile-base: var(--color-slate);
  --frame-fill: var(--tile-base);
  min-height: 9.5rem;
}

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
</style>
