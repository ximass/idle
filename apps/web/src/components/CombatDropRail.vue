<script setup lang="ts">
import type { ActivityDrop } from "@medieval-rpg/contracts";
import { computed, onMounted, onUnmounted, ref, toRef } from "vue";
import { useItemPagination } from "../composables/useItemPagination";
import { itemPresentation, rarityPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import ItemArtIcon from "./ItemArtIcon.vue";
import PixelIcon from "./PixelIcon.vue";

const props = defineProps<{
  entries: readonly ActivityDrop[];
  unread: boolean;
  open: boolean;
  newestId?: string | undefined;
  loaded: boolean;
  failed: boolean;
}>();
defineEmits<{ history: []; inspect: [drop: Extract<ActivityDrop, { kind: "equipment" }>] }>();
const height = ref(window.innerHeight);
const wide = window.matchMedia("(min-width: 80rem)");
const wideStage = ref(wide.matches);
const measure = () => {
  height.value = window.innerHeight;
  wideStage.value = wide.matches;
};
onMounted(() => window.addEventListener("resize", measure));
onUnmounted(() => window.removeEventListener("resize", measure));
// Guard a separate band for the action log even in a short desktop window.
const capacity = computed(() => {
  // Acima de 80rem a barra de combate divide a altura da dock; abaixo fica sobre ela.
  const commands = wideStage.value ? 74 : 154;
  const chrome = 68; // cabeçalho e navegação
  return Math.max(1, Math.min(5, Math.floor((height.value * .58 - commands - chrome) / 32)));
});
const { page, totalPages, pageItems } = useItemPagination(toRef(props, "entries"), capacity);
</script>

<template>
  <aside class="combat-drop-rail pixel-frame" aria-label="Drops desta atividade">
    <header class="rail-head">
      <h2>Drops</h2>
      <button type="button" aria-label="Ver drops" aria-haspopup="dialog" :aria-expanded="open" @click="$emit('history')">
        Histórico <PixelIcon name="book" :size="12" />
        <span v-if="unread" class="unread" aria-hidden="true" />
      </button>
    </header>
    <ol v-if="pageItems.length" class="rail-list" aria-label="Drops desta atividade, mais recentes primeiro">
      <li v-for="entry in pageItems" :key="entry.id" :class="{ 'new-drop': entry.id === newestId }">
        <component
          :is="entry.kind === 'equipment' ? 'button' : 'div'"
          class="rail-row"
          :type="entry.kind === 'equipment' ? 'button' : undefined"
          :aria-haspopup="entry.kind === 'equipment' ? 'dialog' : undefined"
          @click="entry.kind === 'equipment' && $emit('inspect', entry)"
        >
          <ItemArtIcon :definition-id="entry.itemId" :fallback="itemPresentation(entry.itemId).icon" />
          <span class="rail-item" :title="itemPresentation(entry.itemId).name">{{ itemPresentation(entry.itemId).name }}</span>
          <span v-if="entry.kind === 'stack'" class="amount">×{{ formatDecimal(entry.quantity) }}</span>
          <span v-else-if="entry.rarity" class="rarity-mark" :class="rarityPresentation[entry.rarity].className" :title="rarityPresentation[entry.rarity].name">
            <PixelIcon name="spark" :size="12" />
            <span class="sr-only">{{ rarityPresentation[entry.rarity].name }}</span>
          </span>
        </component>
      </li>
    </ol>
    <p v-else class="rail-empty">{{ failed ? "Não foi possível atualizar." : loaded ? "Nenhum drop recente desta atividade." : "Carregando drops…" }}</p>
    <nav v-if="totalPages > 1" class="rail-pages" aria-label="Páginas dos drops da atividade">
      <button type="button" aria-label="Página anterior" :disabled="page <= 1" @click="page--">‹</button>
      <span aria-live="polite" aria-atomic="true">Página {{ page }} de {{ totalPages }}</span>
      <button type="button" aria-label="Próxima página" :disabled="page >= totalPages" @click="page++">›</button>
    </nav>
  </aside>
</template>

<style scoped>
.combat-drop-rail {
  --frame-fill: rgb(21 25 29 / .94);
  --frame-line: var(--color-iron-strong);
  flex-direction: column;
}
.rail-head {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: space-between;
  gap: .25rem;
  padding-inline: .65rem .45rem;
  border-bottom: 1px solid var(--color-iron);
}
.rail-head h2 { font-size: 1.18rem; }
.rail-head button {
  position: relative;
  display: flex;
  min-height: 2.4rem;
  align-items: center;
  gap: .3rem;
  padding-inline: .35rem;
  color: var(--color-gold);
  font-size: .82rem;
  font-weight: 700;
}
.rail-head button:hover { color: var(--color-gold-bright); }
.unread { position: absolute; inset: .25rem 0 auto auto; width: .35rem; height: .35rem; background: var(--color-gold-bright); }
.rail-list li + li { border-top: 1px solid var(--color-iron); }
.rail-list li.new-drop { box-shadow: inset 2px 0 var(--color-gold); background: var(--color-slate); }
.rail-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  width: 100%;
  min-height: 1.9rem;
  align-items: center;
  gap: .35rem;
  padding: .15rem .55rem;
  font-size: .83rem;
  text-align: left;
}
button.rail-row:hover { background: var(--color-slate); }
.rail-item { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; line-height: 1.2; }
.amount { color: var(--color-gold); font-variant-numeric: tabular-nums; }
.rail-empty { padding: .45rem .65rem; color: var(--color-ash); font-size: .82rem; }
.rail-pages { display: flex; justify-content: space-between; align-items: center; padding-inline: .2rem; border-top: 1px solid var(--color-iron); color: var(--color-ash); font-size: .75rem; }
.rail-pages button { min-width: 2.25rem; min-height: 1.75rem; line-height: 1; font-size: 1.25rem; color: var(--color-gold); }
.rail-pages button:disabled { opacity: .4; }
.rail-pages button:not(:disabled):hover { background: var(--color-slate); color: var(--color-gold-bright); }
</style>
