<script setup lang="ts">
import type { ActivityDrop } from "@medieval-rpg/contracts";
import { toRef } from "vue";
import { useItemPagination } from "../composables/useItemPagination";
import { itemPresentation, locationName, rarityPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import ItemArtIcon from "./ItemArtIcon.vue";
import ItemPagination from "./ItemPagination.vue";

const props = defineProps<{ entries: readonly ActivityDrop[]; loaded: boolean; failed: boolean; newestId?: string | undefined }>();
const { page, totalPages, pageItems } = useItemPagination(toRef(props, "entries"), 8);
const emit = defineEmits<{ select: [drop: Extract<ActivityDrop, { kind: "equipment" }>]; retry: [] }>();
const time = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });

function rarityOf(entry: ActivityDrop) {
  return entry.kind === "equipment" && entry.rarity ? rarityPresentation[entry.rarity] : null;
}
</script>

<template>
  <p v-if="!loaded && !failed" class="text-sm text-ash">Buscando recompensas…</p>
  <div v-if="failed" class="mb-2">
    <p class="text-sm text-ash">Não foi possível atualizar os drops.</p>
    <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="emit('retry')">Tentar novamente</button>
  </div>
  <p v-if="loaded && entries.length === 0 && !failed" class="text-sm text-ash">
    Os itens obtidos em expedições e dungeons aparecem aqui.
  </p>
  <ol v-if="entries.length" class="drop-list" aria-label="Últimos drops">
    <li v-for="entry in pageItems" :key="entry.id">
      <component
        :is="entry.kind === 'equipment' ? 'button' : 'div'" class="drop-row"
        :class="{ actionable: entry.kind === 'equipment', fresh: entry.id === newestId }"
        :type="entry.kind === 'equipment' ? 'button' : undefined"
        :aria-haspopup="entry.kind === 'equipment' ? 'dialog' : undefined"
        @click="entry.kind === 'equipment' && emit('select', entry)"
      >
        <span class="drop-icon" :class="rarityOf(entry)?.className">
          <ItemArtIcon :definition-id="entry.kind === 'equipment' ? entry.itemId : null" :fallback="itemPresentation(entry.itemId).icon" />
        </span>
        <span class="min-w-0">
          <strong class="block break-words text-parchment">{{ itemPresentation(entry.itemId).name }}</strong>
          <span v-if="entry.id === newestId" class="block text-xs font-bold text-gold">Novo drop</span>
          <span v-if="rarityOf(entry)" class="block text-xs font-bold" :class="rarityOf(entry)?.className">{{ rarityOf(entry)?.name }}</span>
          <span v-if="entry.kind === 'stack'" class="block text-xs font-bold text-bone">×{{ formatDecimal(entry.quantity) }}</span>
          <span class="block break-words text-xs text-ash">{{ entry.locationId ? locationName(entry.locationId) : "Combate PvE" }}</span>
          <time class="block text-xs text-ash" :datetime="entry.recordedAt">{{ time.format(new Date(entry.recordedAt)) }}</time>
        </span>
      </component>
    </li>
  </ol>
  <ItemPagination v-model:page="page" :total-pages="totalPages" label="Páginas dos drops recentes" />
</template>

<style scoped>
.drop-list { display: grid; gap: .4rem; }
.drop-row {
  display: grid;
  width: 100%;
  min-height: 3.25rem;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: start;
  gap: .45rem;
  padding: .5rem .35rem;
  border: 1px solid var(--color-iron);
  background: var(--color-slate);
  text-align: left;
  line-height: 1.2;
}
.drop-row.actionable:hover { border-color: var(--color-gold); }
.drop-row.fresh { border-color: var(--color-gold); background: color-mix(in oklab, var(--color-slate) 91%, var(--color-gold)); }
.drop-icon {
  display: grid;
  width: 1.85rem;
  height: 1.85rem;
  place-items: center;
  border: 1px solid var(--color-iron);
  background: var(--color-crypt);
}
.drop-icon:not([class*="text-rarity"]) { color: var(--color-ash); }
</style>
