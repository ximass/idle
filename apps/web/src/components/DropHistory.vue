<script setup lang="ts">
import type { ActivityDrop } from "@medieval-rpg/contracts";
import { equipmentRarity } from "@medieval-rpg/contracts";
import { computed, onMounted, onBeforeUnmount, ref, watch } from "vue";
import { useItemPagination } from "../composables/useItemPagination";
import { itemPresentation, locationName, rarityPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import ItemArtIcon from "./ItemArtIcon.vue";
import ItemPagination from "./ItemPagination.vue";

const props = defineProps<{ entries: readonly ActivityDrop[]; loaded: boolean; failed: boolean; newestId?: string | undefined }>();
const height = ref(window.innerHeight);
const measure = () => { height.value = window.innerHeight; };
onMounted(() => window.addEventListener("resize", measure));
onBeforeUnmount(() => window.removeEventListener("resize", measure));
const emit = defineEmits<{ select: [drop: Extract<ActivityDrop, { kind: "equipment" }>]; retry: [] }>();
const time = new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" });
const byName = new Intl.Collator("pt-BR", { sensitivity: "base" });
const query = ref("");
const kind = ref<"" | "equipment" | "material" | "consumable">("");
const origin = ref("");
const order = ref<"newest" | "oldest" | "name" | "rarity">("newest");
const fold = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").trim().toLocaleLowerCase("pt-BR");
const originKey = (entry: ActivityDrop) => entry.locationId ?? "unknown";
const originName = (id: string) => id === "unknown" ? "Combate PvE" : locationName(id);
const origins = computed(() => [...new Set(props.entries.map(originKey))]
  .sort((a, b) => byName.compare(originName(a), originName(b))));
const nameOf = (entry: ActivityDrop) => itemPresentation(entry.itemId).name;
const kindOf = (entry: ActivityDrop) => entry.kind === "equipment" ? "equipment"
  : itemPresentation(entry.itemId).kind === "consumable" ? "consumable" : "material";
const rank = (entry: ActivityDrop) => entry.kind === "equipment" && entry.rarity
  ? equipmentRarity.options.indexOf(entry.rarity) : -1;
const newestFirst = (a: ActivityDrop, b: ActivityDrop) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt);
const filtered = computed(() => {
  const name = fold(query.value);
  return props.entries.filter(entry =>
    (kind.value === "" || kindOf(entry) === kind.value) &&
    (origin.value === "" || originKey(entry) === origin.value) &&
    fold(nameOf(entry)).includes(name),
  ).sort((a, b) => {
    if (order.value === "name") return byName.compare(nameOf(a), nameOf(b)) || newestFirst(a, b);
    if (order.value === "rarity") return rank(b) - rank(a) || newestFirst(a, b);
    return order.value === "oldest" ? newestFirst(b, a) : newestFirst(a, b);
  });
});
// Reserve espaço para filtros, navegação e possíveis quebras de linha na folha.
const capacity = computed(() => Math.max(1, Math.min(8, Math.floor((height.value - 300) / 69))));
const { page, totalPages, pageItems, resetPage } = useItemPagination(filtered, capacity);
watch([query, kind, origin, order], resetPage);
watch(origins, values => { if (origin.value && !values.includes(origin.value)) origin.value = ""; });

function clearFilters() {
  query.value = "";
  kind.value = "";
  origin.value = "";
}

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
  <div v-if="entries.length" role="group" aria-label="Filtrar e ordenar drops" class="drop-controls">
    <label>Item <input v-model="query" type="search" class="field" placeholder="Buscar pelo nome…" /></label>
    <label>Tipo
      <select v-model="kind" class="field">
        <option value="">Todos os tipos</option>
        <option value="equipment">Equipamentos</option>
        <option value="material">Materiais</option>
        <option value="consumable">Consumíveis</option>
      </select>
    </label>
    <label>Origem
      <select v-model="origin" class="field">
        <option value="">Todas as origens</option>
        <option v-for="id in origins" :key="id" :value="id">{{ originName(id) }}</option>
      </select>
    </label>
    <label>Ordenar por
      <select v-model="order" class="field">
        <option value="newest">Mais recentes</option>
        <option value="oldest">Mais antigos</option>
        <option value="name">Nome (A–Z)</option>
        <option value="rarity">Maior raridade</option>
      </select>
    </label>
  </div>
  <p v-if="entries.length && !filtered.length" class="drop-empty">
    Nenhum drop com esses filtros.
    <button type="button" class="btn btn-secondary pixel-frame" @click="clearFilters">Limpar filtros</button>
  </p>
  <ol v-if="pageItems.length" class="drop-list" aria-label="Últimos drops">
    <li v-for="entry in pageItems" :key="entry.id">
      <component
        :is="entry.kind === 'equipment' ? 'button' : 'div'" class="drop-row"
        :class="{ actionable: entry.kind === 'equipment', fresh: entry.id === newestId }"
        :type="entry.kind === 'equipment' ? 'button' : undefined"
        :aria-haspopup="entry.kind === 'equipment' ? 'dialog' : undefined"
        @click="entry.kind === 'equipment' && emit('select', entry)"
      >
        <span class="drop-icon" :class="rarityOf(entry)?.className">
          <ItemArtIcon :definition-id="entry.itemId" :fallback="itemPresentation(entry.itemId).icon" />
        </span>
        <span class="min-w-0">
          <span class="drop-title">
            <strong class="min-w-0 break-words text-parchment">{{ nameOf(entry) }}</strong>
            <span v-if="entry.kind === 'stack'" class="text-xs font-bold text-gold">×{{ formatDecimal(entry.quantity) }}</span>
            <span v-else-if="rarityOf(entry)" class="text-xs font-bold" :class="rarityOf(entry)?.className">{{ rarityOf(entry)?.name }}</span>
          </span>
          <span class="drop-meta text-xs text-ash">
            <span v-if="entry.id === newestId" class="font-bold text-gold">Novo drop</span>
            <span class="break-words">{{ originName(originKey(entry)) }}</span>
            <time :datetime="entry.recordedAt">{{ time.format(new Date(entry.recordedAt)) }}</time>
          </span>
        </span>
      </component>
    </li>
  </ol>
  <ItemPagination v-model:page="page" :total-pages="totalPages" label="Páginas dos drops recentes" />
</template>

<style scoped>
.drop-controls { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: .45rem .55rem; margin-bottom: .7rem; }
.drop-controls label { display: grid; gap: .2rem; color: var(--color-ash); font-size: .8rem; }
.drop-controls .field { width: 100%; min-width: 0; min-height: 2.75rem; padding-inline: .45rem; color: var(--color-bone); font-size: .875rem; }
.drop-empty { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; color: var(--color-ash); font-size: .875rem; }
@media (width >= 48rem) {
  .drop-controls { grid-template-columns: minmax(0, 1.35fr) repeat(3, minmax(0, 1fr)); }
}
.drop-list { display: grid; gap: .4rem; }
.drop-row {
  display: grid;
  width: 100%;
  min-height: 3.25rem;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: .45rem;
  padding: .35rem .45rem;
  border: 1px solid var(--color-iron);
  background: var(--color-slate);
  text-align: left;
  line-height: 1.2;
}
.drop-title, .drop-meta { display: flex; flex-wrap: wrap; align-items: baseline; gap: .05rem .5rem; }
.drop-meta { margin-top: .125rem; }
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
