<script setup lang="ts">
import { useLedgerCapacity } from "../composables/useLedgerCapacity";
import LedgerHelp from "./LedgerHelp.vue";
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
const query = ref("");
const normalize = (text: string) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR").trim();
const needle = computed(() => normalize(query.value));

function ownerName(characterId: string): string {
  return characterClassName(roster.find(characterId)) ?? "outro personagem";
}

const inventoryRows = computed(() => (inventory.inventory?.equipment ?? []).map((item) => {
  const presentation = itemPresentation(item.definitionId);
  return {
    item,
    name: presentation.name,
    icon: presentation.icon,
    searchName: normalize(presentation.name),
    rarity: rarityPresentation[item.rarity],
    slot: slotPresentation[item.slot].name,
    modifiers: item.modifiers.map(formatModifier).join(", "),
    owner: item.equipped === null ? null : ownerName(item.equipped.characterId),
    maxed: item.enhancementLevel >= ENHANCEMENT_MAX_LEVEL,
  };
})
  .toSorted((a, b) => Number(b.owner !== null) - Number(a.owner !== null)
    || rarityRank(b.item.rarity) - rarityRank(a.item.rarity) || b.item.enhancementLevel - a.item.enhancementLevel
    || a.name.localeCompare(b.name, "pt-BR")));

const rows = computed(() => inventoryRows.value.filter(({ searchName, owner }) =>
  searchName.includes(needle.value) && (filter.value === "all" || (filter.value === "equipped" ? owner !== null : owner === null))));


function enhance(id: string): void {
  equipmentId.value = id;
  dialogOpen.value = true;
}
const { width, height } = useLedgerCapacity();
// Keep the plaza, filters and paginator in view; never split an inventory row.
const cardSize = computed(() => width.value < 950 ? Math.min(4, Math.max(1, Math.floor((height.value - 440) / 110))) : Math.min(16,
  (width.value >= 1104 ? 2 : 1) * Math.max(1, Math.floor((height.value - 210) / 92))));
const { page: rowsPage, totalPages: rowsPages, pageItems: rowsVisible, resetPage: resetRowsPage } = useItemPagination(rows, cardSize);
watch([filter, query], resetRowsPage);
</script>

<template>
  <div class="grid gap-4">
    <div class="workbench-tools">
      <input v-model="query" type="search" class="gear-search" aria-label="Buscar equipamento por nome" placeholder="Buscar equipamento…">
      <LedgerHelp title="Como aprimorar">
        <p class="max-w-[60ch] text-sm text-ash">
          Cada tentativa mira o próximo nível, de +0 a +10, e gasta ouro e pó de aprimoramento. A chance cai a cada nível. Se a
          tentativa falhar, o ouro e o pó se perdem, mas o item não é destruído e o nível não diminui. O pó só vem da reciclagem.
        </p>
      </LedgerHelp>
    </div>

    <FilterChips v-model="filter" :options="filters" label="Filtrar equipamentos" />

    <p v-if="inventory.inventory === null" role="status" class="text-ash">Carregando o inventário…</p>
    <p v-else-if="rows.length === 0" class="text-ash">
      {{ needle ? "Nenhum equipamento com esse nome." : filter === "all" ? "Você não tem equipamentos para aprimorar." : "Nenhum equipamento neste filtro." }}
    </p>
    <ul v-else class="forge-list grid gap-1" aria-label="Equipamentos que podem ser aprimorados">
      <li v-for="row in rowsVisible" :key="row.item.id" class="row pixel-frame" :class="{ enhanced: row.item.enhancementLevel > 0 }">
        <span class="grid size-9 shrink-0 place-items-center bg-ink text-parchment" aria-hidden="true">
          <ItemArtIcon :definition-id="row.item.definitionId" :fallback="row.icon" :size="36" />
        </span>
        <div class="min-w-0">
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
          class="forge-action"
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
.workbench-tools { display: flex; align-items: center; gap: .65rem; }
.gear-search { min-width: 0; flex: 1; background: var(--color-ink); border: 1px solid var(--color-iron); padding: .3rem .5rem; color: var(--color-parchment); }
.workbench-tools :deep(.help-trigger) { white-space: nowrap; }
.forge-list { align-content: start; }
.row { --frame-fill: var(--color-slate); display: grid; grid-template-columns: auto minmax(0,1fr) auto; gap: .4rem; align-items: center; padding: .4rem .5rem; }
.row p { line-height: 1.12; }
.row p:not(:first-child) { font-size: .78rem; margin-top: .12rem; }
.row.enhanced { --frame-line: var(--color-gold); }
.forge-action { min-height: 2.5rem; padding: .2rem .45rem; border: 1px solid var(--color-iron-strong); font-size: .8rem; font-weight: 700; color: var(--color-parchment); }
.forge-action:disabled { color: var(--color-ash); }
.forge-action:not(:disabled):hover { border-color: var(--color-gold); }
@container (min-width: 69rem) { .forge-list { grid-template-columns: repeat(2,minmax(0,1fr)); } }
</style>
