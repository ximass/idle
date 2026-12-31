<script setup lang="ts">
import type { Character, EquipmentSlot } from "@medieval-rpg/contracts";
import { equipmentRarity } from "@medieval-rpg/contracts";
import ItemArtIcon from "../components/ItemArtIcon.vue";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { useEconomyPageSize } from "../composables/useEconomyPageSize";
import ItemPagination from "../components/ItemPagination.vue";
import ModifierChanges from "../components/ModifierChanges.vue";
import ItemSummary from "../components/ItemSummary.vue";
import { useItemPagination } from "../composables/useItemPagination";
import { slotPresentation, itemPresentation, rarityPresentation } from "../content/labels";
import { createIntentKeys, eligibility, equippedBy } from "../equipment";
import { compareModifiers } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";

const linesPerPage = useEconomyPageSize(3, 4, 6);
const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{ character: Character; slotId: EquipmentSlot | null }>();

const inventory = useInventoryStore();
const roster = useRosterStore();
const activities = useActivitiesStore();
const intents = createIntentKeys();
const pending = ref<string | null>(null);
const failure = ref<string | null>(null);

const title = computed(() => (props.slotId === null ? "Equipamento" : slotPresentation[props.slotId].name));
const current = computed(() => (props.slotId === null ? undefined : equippedBy(inventory.inventory, props.character.id).get(props.slotId)));
const missingCurrent = computed(() => inventory.inventory?.unavailableEquipment.some(item =>
  item.equipped?.characterId === props.character.id && item.equipped.slot === props.slotId));
const currentName = computed(() => current.value ? itemPresentation(current.value.definitionId).name : missingCurrent.value ? "Item indisponível" : "Nada.");
const currentDetails = ref(false);
const search = ref("");
const compatible = ref(false);
/** Linha sob o ponteiro ou o foco: só antecipa a prévia enquanto nada foi escolhido. */
const previewed = ref<string | null>(null);
/** Linha ativada: a prévia e o botão de troca ficam nela até outra ativação. */
const pinned = ref<string | null>(null);
// A partir de 48rem a prévia aparece ao lado da lista; abaixo disso, a linha abre o diálogo de detalhes.
const wideQuery = window.matchMedia("(min-width: 48rem)");
const wide = ref(wideQuery.matches);
function syncWide() { wide.value = wideQuery.matches; }
onMounted(() => { syncWide(); wideQuery.addEventListener("change", syncWide); });
onBeforeUnmount(() => wideQuery.removeEventListener("change", syncWide));
const details = ref(false);
const inspectedId = ref<string | null>(null);
const normalize = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("pt-BR").trim();
const candidates = computed(() => (inventory.inventory?.equipment ?? [])
  .filter(item => !item.equipped && item.slot === props.slotId)
  .map(item => ({ item, art: itemPresentation(item.definitionId), rarity: rarityPresentation[item.rarity],
    group: !item.classes.includes(props.character.classId) ? 2 : item.minimumLevel > props.character.level ? 1 : 0,
    changes: compareModifiers(item.modifiers, current.value?.modifiers ?? []) }))
  .sort((a,b) => a.group-b.group || equipmentRarity.options.indexOf(b.item.rarity)-equipmentRarity.options.indexOf(a.item.rarity)
    || b.item.minimumLevel-a.item.minimumLevel || b.item.enhancementLevel-a.item.enhancementLevel
    || a.art.name.localeCompare(b.art.name,"pt-BR")));
const filtered = computed(() => candidates.value.filter(row => (!compatible.value || row.group < 2) && normalize(row.art.name).includes(normalize(search.value))));
const { page, pageItems, totalPages, resetPage } = useItemPagination(filtered, linesPerPage);
// A escolha fixada continua na prévia ao trocar de página ou redimensionar; some apenas se os filtros a excluírem.
const entry = computed(() => filtered.value.find(x => x.item.id === pinned.value)
  ?? pageItems.value.find(x => x.item.id === previewed.value) ?? pageItems.value[0]);
const inspected = computed(() => candidates.value.find(row => row.item.id === inspectedId.value));
const inspectedReason = computed(() => inspected.value && eligibility(inspected.value.item, props.character));
watch(inspected, row => { if (!row) details.value=false; });
const reason = computed(() => entry.value && eligibility(entry.value.item, props.character));
watch([search,compatible], resetPage);
watch([open, () => props.slotId, () => props.character.id], () => {
  resetPage(); search.value=""; compatible.value=false; previewed.value=null; pinned.value=null; details.value=false; currentDetails.value=false; failure.value=null;
});
function choose(id:string) {
  pinned.value=id; failure.value=null;
  if (!wide.value) { inspectedId.value=id; details.value=true; }
}
async function setItem(equipmentId: string | null): Promise<void> {
  if (props.slotId === null) return;
  const intent = `${props.character.id}:${props.slotId}:${equipmentId ?? "none"}`;
  pending.value = equipmentId ?? "none";
  failure.value = null;
  try {
    await roster.setEquipment(props.character.id, props.slotId, equipmentId, intents.get(intent));
    intents.settle(intent);
    open.value = false;
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = null;
  }
}
</script>

<template>
  <AdaptiveDialog width="wide" v-model:open="open" :title="title">
    <div v-if="props.slotId" class="slot-layout grid gap-2">
      <p v-if="activities.isCombatActive(props.character.id)" class="border-l-2 border-gold pl-3 text-sm">
      Trocar o equipamento encerra a atividade em andamento. As recompensas dos encontros concluídos são mantidas.
      </p>
      <section aria-labelledby="slot-current" class="current">
        <div><h3 id="slot-current" class="eyebrow">Equipado agora</h3>
          <button v-if="current" type="button" aria-haspopup="dialog" class="current-link" @click="currentDetails=true">
            <ItemArtIcon :definition-id="current.definitionId" :fallback="itemPresentation(current.definitionId).icon" :size="24" />
            <strong>{{ currentName }}</strong> <span aria-hidden="true">›</span></button>
          <strong v-else>{{ currentName }}</strong>
          <span v-if="current?.enhancementLevel"> +{{ current.enhancementLevel }}</span>
          <p v-if="!current && !missingCurrent && props.slotId==='main-hand'" class="text-xs text-ash">Sem arma, o personagem usa o ataque básico da classe.</p>
        </div>
        <button v-if="current" type="button" class="btn btn-secondary pixel-frame" :disabled="pending !== null" @click="setItem(null)">Remover</button>
      </section>
      <section aria-labelledby="slot-candidates" class="catalog">
        <h3 id="slot-candidates" class="eyebrow">Livres no inventário · {{ filtered.length }}</h3>
        <div v-if="candidates.length" class="filters">
          <input v-model="search" type="search" aria-label="Buscar equipamento" placeholder="Buscar por nome" />
          <label><input v-model="compatible" type="checkbox" /> Só compatíveis</label>
        </div>
        <ul v-if="pageItems.length" aria-label="Equipamentos livres" class="choices">
          <li v-for="row in pageItems" :key="row.item.id">
            <button type="button" class="choice" :data-selected="entry?.item.id===row.item.id"
              :aria-current="wide && entry?.item.id===row.item.id ? 'true' : undefined" :aria-haspopup="wide ? undefined : 'dialog'"
              @pointerenter="($event.pointerType==='mouse') && (previewed=row.item.id)" @focus="previewed=row.item.id" @click="choose(row.item.id)">
              <ItemArtIcon :definition-id="row.item.definitionId" :fallback="row.art.icon" :size="24" />
              <span><strong>{{ row.art.name }}{{ row.item.enhancementLevel ? ' +'+row.item.enhancementLevel : '' }}</strong>
                <small><b :class="row.rarity.className">{{ row.rarity.name }}</b> · Nv. {{ row.item.minimumLevel }} · {{ ['Equipável','Nível insuficiente','Outra classe'][row.group] }}</small>
                <small class="diff"><ModifierChanges :changes="row.changes" /></small>
              </span><span aria-hidden="true">›</span>
            </button>
          </li>
        </ul>
        <p v-else class="text-ash">{{ candidates.length ? 'Nenhum item corresponde aos filtros.' : 'Nenhum item livre para este espaço. Novos itens chegam com as recompensas das atividades.' }}</p>
        <ItemPagination v-model:page="page" :total-pages="totalPages" label="Paginação dos equipamentos livres" />
      </section>
      <section v-if="entry" class="preview" aria-label="Prévia do equipamento">
        <h3 class="eyebrow">Prévia do equipamento</h3><ItemSummary :item="entry.item" />
        <p v-if="current" class="text-sm">Em relação ao atual: <ModifierChanges :changes="entry.changes" /></p>
        <p v-if="missingCurrent" class="text-sm text-ash">Os atributos da peça atual estão indisponíveis para comparação.</p>
        <p v-if="reason && !reason.ok" class="text-ember">{{ reason.reason }}</p>
        <template v-else>
          <p v-if="activities.isCombatActive(props.character.id)" class="text-sm text-ash">A troca encerra a atividade em andamento.</p>
          <button type="button" class="btn btn-primary pixel-frame" :disabled="pending!==null" @click="setItem(entry.item.id)">{{ current || missingCurrent ? 'Trocar por este' : 'Equipar' }}</button>
        </template>
      </section>
      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
    </div>
    <AdaptiveDialog v-if="open && current" v-model:open="currentDetails" title="Equipado agora"><ItemSummary :item="current" /></AdaptiveDialog>
    <AdaptiveDialog v-if="open && inspected" v-model:open="details" :title="inspected.art.name">
      <ItemSummary :item="inspected.item" hide-name />
      <p class="mt-2 text-sm"><strong>Equipado agora:</strong> {{ currentName }}</p>
      <p v-if="current" class="text-sm">Em relação ao atual: <ModifierChanges :changes="inspected.changes" /></p>
      <p v-if="activities.isCombatActive(props.character.id)" class="text-sm text-ash">A troca encerra a atividade em andamento.</p>
      <p v-if="missingCurrent" class="text-sm text-ash">Os atributos da peça atual estão indisponíveis para comparação.</p>
        <p v-if="inspectedReason && !inspectedReason.ok" class="text-ember">{{ inspectedReason.reason }}</p>
      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
      <template #footer><button class="btn btn-secondary pixel-frame" @click="details=false">Voltar à lista</button>
        <button v-if="inspectedReason?.ok" class="btn btn-primary pixel-frame" :disabled="pending!==null" @click="setItem(inspected.item.id)">{{ current || missingCurrent ? 'Trocar por este' : 'Equipar' }}</button>
      </template>
    </AdaptiveDialog>
  </AdaptiveDialog>
</template>
<style scoped>
.current-link {display:inline-flex;align-items:center;gap:.35rem;text-align:left}.current-link:hover {color:var(--color-gold)}
.current,.filters,.choice {display:flex;align-items:center;gap:.6rem}
.current {justify-content:space-between;background:var(--color-ink);border-left:3px solid var(--color-gold);padding:.45rem .65rem}
.eyebrow {color:var(--color-ash);font:700 .72rem/1.4 sans-serif;letter-spacing:.05em;text-transform:uppercase}
.filters {margin:.3rem 0;font-size:.8rem}
.filters input[type=search] {min-width:0;width:100%;flex:1;border:1px solid var(--color-iron);padding:.35rem;background:var(--color-ink)}
.filters label {white-space:nowrap}
.choice {width:100%;text-align:left;border-bottom:1px solid var(--color-iron);padding:.32rem .45rem;line-height:1.2}
.choice:hover {background:var(--color-ink)}
.choice[data-selected=true] {background:var(--color-ink);box-shadow:inset 2px 0 var(--color-gold)}
.choice span:nth-child(2) {flex:1;min-width:0}.choice strong,.choice small {display:block}.choice small {color:var(--color-ash);font-size:.72rem}
.preview {display:none}
@media(min-width:48rem){.slot-layout{grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);align-items:start}.current,.slot-layout>p{grid-column:1/-1}.preview{display:grid;gap:.6rem;padding:.75rem;border:1px solid var(--color-iron)}}
</style>
