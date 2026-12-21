<script setup lang="ts">
import type { EquipmentInstance } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { classPresentation, itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import { eligibility, equippedBy } from "../equipment";
import { pairModifiers } from "../format";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";
import { useActivitiesStore } from "../stores/activities";
import { useItemPagination } from "../composables/useItemPagination";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import ItemArtIcon from "./ItemArtIcon.vue";
import ItemPagination from "./ItemPagination.vue";
import PixelIcon from "./PixelIcon.vue";
const props = withDefaults(defineProps<{ item: EquipmentInstance; heading?: string }>(), {
  heading: "Comparar com seus heróis",
});
const emit = defineEmits<{ close: [] }>();
const roster = useRosterStore(), inventory = useInventoryStore(), activities = useActivitiesStore();
const selected = ref<string | null>(null);
const wearers = computed(() => (roster.characters ?? []).map(hero => {
  const stock = inventory.inventory, item = props.item;
  const current = equippedBy(stock, hero.id).get(item.slot);
  const missing = stock?.unavailableEquipment.some(row => row.equipped?.characterId === hero.id && row.equipped.slot === item.slot);
  const currentName = current ? itemPresentation(current.definitionId).name + (current.enhancementLevel ? ' +' + current.enhancementLevel : '')
    : !stock ? 'Inventário ainda não carregado' : missing ? 'Item indisponível' : 'Espaço vazio';
  const requirement = eligibility(item, hero);
  return { hero, name: classPresentation[hero.classId].name, current, currentName, requirement,
    alreadyEquipped: item.equipped?.characterId === hero.id, equippedElsewhere: !!item.equipped && item.equipped.characterId !== hero.id,
    available: !!stock && !missing, pairs: !stock || missing ? [] : pairModifiers(current?.modifiers ?? [], item.modifiers) };
}));
const detail = computed(() => wearers.value.find(w => w.hero.id === selected.value));
const visible = computed({ get: () => !!detail.value, set: v => { if (!v) selected.value = null; } });
const { page, totalPages, pageItems, resetPage } = useItemPagination(computed(() => detail.value?.pairs ?? []), 5);
watch(selected, resetPage);
watch(() => props.item.id, () => { selected.value = null; });
</script>
<template>
  <section :aria-label="heading" class="comparison">
    <h3 class="font-bold text-parchment">{{ heading }} <small class="text-ash">· {{ slotPresentation[item.slot].name }}</small></h3>
    <p v-if="!roster.characters" class="text-sm text-ash">Carregando heróis…</p>
    <p v-else-if="!wearers.length" class="text-sm text-ash">Nenhum herói recrutado para comparar.</p>
    <ul v-else class="heroes">
      <li v-for="w in wearers" :key="w.hero.id" :data-compare-hero="w.hero.id" class="hero">
        <div class="hero-name"><PixelIcon :name="classPresentation[w.hero.classId].icon" :size="12" class="text-gold" /><strong>{{ w.name }}</strong><small>Nv. {{ w.hero.level }}</small></div>
        <div class="current">
          <ItemArtIcon :definition-id="w.current?.definitionId ?? null" :fallback="w.current ? itemPresentation(w.current.definitionId).icon : slotPresentation[item.slot].icon" :size="24" :class="{ 'opacity-50': !w.current }" />
          <div>
            <small>Equipado agora<span v-if="w.current"> · <span :class="rarityPresentation[w.current.rarity].className">{{ rarityPresentation[w.current.rarity].name }}</span></span></small>
            <strong>{{ w.currentName }}</strong>
          </div>
        </div>
        <p class="status" :class="!w.requirement.ok ? 'text-ember' : w.equippedElsewhere ? 'text-gold' : 'text-moss'">{{ !w.requirement.ok ? w.requirement.reason : w.alreadyEquipped ? 'Já equipado neste herói.' : w.equippedElsewhere ? 'Compatível. Em uso por outro herói.' : 'Classe e nível compatíveis.' }}</p>
        <div class="commands">
          <button v-if="w.available" type="button" class="action" aria-haspopup="dialog" :aria-label="'Comparar bônus de ' + w.name" @click="selected = w.hero.id">Bônus</button>
          <slot name="action" :hero="w.hero" :eligible="w.requirement.ok" :already-equipped="w.alreadyEquipped" :equipped-elsewhere="w.equippedElsewhere">
            <RouterLink class="action" :aria-label="'Ver equipamento de ' + w.name" :to="{ name: 'character', params: { id: w.hero.id }, query: { aba: 'equipamento' } }" @click="emit('close')">Ficha ›</RouterLink>
          </slot>
        </div>
      </li>
    </ul>
    <AdaptiveDialog v-model:open="visible" :title="'Bônus de ' + (detail?.name ?? '')">
      <template v-if="detail">
        <p class="text-sm text-ash">Atual: {{ detail.currentName }}. Candidato: {{ itemPresentation(item.definitionId).name }}{{ item.enhancementLevel ? ' +' + item.enhancementLevel : '' }}.</p>
        <p v-if="!detail.requirement.ok" class="text-sm text-ember">{{ detail.requirement.reason }} Comparação de atributos dos itens, sem troca.</p>
        <table v-if="detail.pairs.length" class="mt-2 w-full text-sm">
          <caption class="sr-only">Bônus de equipamento de {{ detail.name }}</caption>
          <thead><tr><th class="text-left">Bônus</th><th>Atual</th><th>Candidato</th></tr></thead>
          <tbody><tr v-for="p in pageItems" :key="p.key" class="border-t border-iron"><th class="py-1 text-left font-normal">{{ p.name }}</th><td class="text-center">{{ p.before }}</td><td class="text-center" :class="p.direction === 'gain' ? 'text-moss' : p.direction === 'loss' ? 'text-ember' : ''">{{ p.after }}</td></tr></tbody>
        </table>
        <p v-else class="text-sm">Nenhum dos itens concede bônus de atributos.</p>
        <ItemPagination v-model:page="page" :total-pages="totalPages" label="Páginas de bônus do equipamento" />
        <p v-if="activities.isCombatActive(detail.hero.id)" class="mt-2 text-sm text-gold">Trocar equipamento encerraria a atividade de combate. A ficha pede confirmação.</p>
      </template>
    </AdaptiveDialog>
  </section>
</template>
<style scoped>
.comparison { container-type:inline-size; min-width:0; }
.heroes { display:grid; gap:.35rem; margin-top:.35rem; }
.hero { display:grid; grid-template-columns:minmax(0,1fr) auto; gap:.1rem .4rem; align-items:center; padding:.35rem .5rem; border:1px solid var(--color-iron); background:var(--color-ink); }
.hero-name,.current,.commands { display:flex; align-items:center; gap:.35rem; }
.hero-name { grid-column:1/-1; font-size:.875rem; }
.hero small { color:var(--color-ash); font-size:.75rem; }
.current { grid-column:1; overflow-wrap:anywhere; line-height:1.12; }
.current small,.current strong { display:block; }
.current strong { font-size:.875rem; }
.status { grid-column:1; font-size:.75rem; }
.commands { grid-column:2; grid-row:2/4; flex-wrap:wrap; justify-content:flex-end; max-width:6.5rem; }
.action { display:inline-grid; place-items:center; min-height:1.85rem; padding:0 .25rem; color:var(--color-gold); font-size:.8125rem; text-decoration:underline; text-underline-offset:3px; }
@container (min-width: 38rem) {
  .heroes { grid-template-columns:repeat(3,minmax(0,1fr)); }
  .hero { display:flex; flex-direction:column; align-items:stretch; gap:.4rem; }
  .commands { margin-top:auto; justify-content:flex-start; max-width:none; }
}
</style>
