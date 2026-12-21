<script setup lang="ts">
import { useItemPagination } from "../composables/useItemPagination";
import ItemPagination from "./ItemPagination.vue";
import { ENHANCEMENT_MAX_LEVEL } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { rarityRank } from "../capital";
import { characterClassName, itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import EnhancementDialog from "../dialogs/EnhancementDialog.vue";
import { formatModifier } from "../format";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import EnhancementTag from "./EnhancementTag.vue";
import FilterChips from "./FilterChips.vue";
import ItemArtIcon from "./ItemArtIcon.vue";

/**
 * Equipamentos da conta e o acesso à tentativa de aprimoramento (D-313). Itens equipados também podem ser
 * aprimorados; a janela da tentativa avisa quando isso encerra a atividade do personagem (D-319).
 */
const inventory = useInventoryStore();
const roster = useRosterStore();

const filters = [
  { id: "all", label: "Todos" },
  { id: "equipped", label: "Equipados" },
  { id: "free", label: "Livres" },
] as const;
type FilterId = (typeof filters)[number]["id"];
const filter = ref<FilterId>("all");
const equipmentId = ref<string | null>(null);
const dialogOpen = ref(false);

function ownerName(characterId: string): string {
  return characterClassName(roster.find(characterId)) ?? "outro personagem";
}

const rows = computed(() => (inventory.inventory?.equipment ?? []).map((item) => {
  const presentation = itemPresentation(item.definitionId);
  return {
    item,
    name: presentation.name,
    icon: presentation.icon,
    rarity: rarityPresentation[item.rarity],
    slot: slotPresentation[item.slot].name,
    modifiers: item.modifiers.map(formatModifier).join(", "),
    owner: item.equipped === null ? null : ownerName(item.equipped.characterId),
    maxed: item.enhancementLevel >= ENHANCEMENT_MAX_LEVEL,
  };
}).filter(({ owner }) => filter.value === "all" || (filter.value === "equipped" ? owner !== null : owner === null))
  .toSorted((a, b) => Number(b.owner !== null) - Number(a.owner !== null)
    || rarityRank(b.item.rarity) - rarityRank(a.item.rarity) || b.item.enhancementLevel - a.item.enhancementLevel
    || a.name.localeCompare(b.name, "pt-BR")));

function enhance(id: string): void {
  equipmentId.value = id;
  dialogOpen.value = true;
}
const { page: rowsPage, totalPages: rowsPages, pageItems: rowsVisible, resetPage: resetRowsPage } = useItemPagination(rows, 8);
watch(filter, resetRowsPage);
</script>

<template>
  <div class="grid gap-4">
    <p class="max-w-[60ch] text-sm text-ash">
      Cada tentativa mira o próximo nível, de +0 a +10, e gasta ouro e pó de aprimoramento. A chance cai a cada nível. Se a
      tentativa falhar, o ouro e o pó se perdem, mas o item não é destruído e o nível não diminui. O pó só vem da reciclagem.
    </p>

    <FilterChips v-model="filter" :options="filters" label="Filtrar equipamentos" />

    <p v-if="inventory.inventory === null" role="status" class="text-ash">Carregando o inventário…</p>
    <p v-else-if="rows.length === 0" class="text-ash">
      {{ filter === "all" ? "Você não tem equipamentos para aprimorar." : "Nenhum equipamento neste filtro." }}
    </p>
    <ul v-else class="grid gap-2" aria-label="Equipamentos que podem ser aprimorados">
      <li v-for="row in rowsVisible" :key="row.item.id" class="row pixel-frame" :class="{ enhanced: row.item.enhancementLevel > 0 }">
        <span class="grid size-12 shrink-0 place-items-center bg-ink text-parchment" aria-hidden="true">
          <ItemArtIcon :definition-id="row.item.definitionId" :fallback="row.icon" :size="36" />
        </span>
        <div class="min-w-0 flex-1 basis-40">
          <p class="font-bold text-parchment wrap-anywhere">{{ row.name }} <EnhancementTag :level="row.item.enhancementLevel" /></p>
          <p class="text-sm">
            <span class="font-bold" :class="row.rarity.className">{{ row.rarity.name }}</span>,
            <span class="text-ash">{{ row.slot.toLowerCase() }}, nível {{ row.item.minimumLevel }}+</span>
          </p>
          <p v-if="row.modifiers" class="text-sm text-moss">{{ row.modifiers }}</p>
          <p v-if="row.owner" class="text-sm text-ash">Equipado por {{ row.owner }}</p>
        </div>
        <button
          type="button"
          class="btn btn-secondary pixel-frame w-full min-[30rem]:w-auto"
          :disabled="row.maxed"
          aria-haspopup="dialog"
          :aria-label="`Aprimorar: ${row.name}${row.item.enhancementLevel > 0 ? ` +${row.item.enhancementLevel}` : ''}`"
          @click="enhance(row.item.id)"
        >
          {{ row.maxed ? "Aprimoramento máximo" : "Aprimorar" }}
        </button>
      </li>
    </ul>
    <ItemPagination v-model:page="rowsPage" :total-pages="rowsPages" label="Equipamentos para aprimorar" />

    <EnhancementDialog v-model:open="dialogOpen" :equipment-id="equipmentId" />
  </div>
</template>

<style scoped>
.row {
  --frame-fill: var(--color-slate);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 0.75rem;
  padding: 0.625rem 0.75rem;
}

.row.enhanced {
  --frame-line: var(--color-gold);
}
</style>
