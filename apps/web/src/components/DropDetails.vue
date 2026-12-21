<script setup lang="ts">
import type { EquipmentInstance } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import EquipmentComparison from "./EquipmentComparison.vue";
import ItemArtIcon from "./ItemArtIcon.vue";
import ItemSummary from "./ItemSummary.vue";
const props = defineProps<{ item: EquipmentInstance | null }>();
const emit = defineEmits<{ close: [] }>();
const open = computed({ get: () => !!props.item, set: v => { if (!v && props.item) emit("close"); } });
const summary = ref(false);
watch(() => props.item?.id, () => { summary.value = false; });
const title = computed(() => props.item ? itemPresentation(props.item.definitionId).name + (props.item.enhancementLevel ? ' +' + props.item.enhancementLevel : '') : 'Detalhes do drop');
</script>
<template>
  <AdaptiveDialog v-model:open="open" :title="title" width="wide">
    <div v-if="item" class="grid gap-2">
      <div class="flex items-center gap-2 border-b border-iron pb-2">
        <ItemArtIcon :definition-id="item.definitionId" :fallback="itemPresentation(item.definitionId).icon" :size="36" />
        <div class="min-w-0 flex-1 text-sm"><strong :class="rarityPresentation[item.rarity].className">{{ rarityPresentation[item.rarity].name }}</strong><p>{{ slotPresentation[item.slot].name }} · Nível {{ item.minimumLevel }}+</p></div>
        <button type="button" aria-haspopup="dialog" class="px-1 py-2 text-sm text-gold underline" @click="summary = true">Ficha do item</button>
      </div>
      <EquipmentComparison :item="item" @close="emit('close')" />
      <p class="text-xs text-ash">Abrir a ficha não troca o equipamento.</p>
      <AdaptiveDialog v-model:open="summary" :title="title"><ItemSummary :item="item" hide-name /></AdaptiveDialog>
    </div>
  </AdaptiveDialog>
</template>
