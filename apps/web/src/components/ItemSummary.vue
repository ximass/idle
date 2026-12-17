<script setup lang="ts">
import { classId, type EquipmentInstance } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { classPresentation, itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import { formatModifier } from "../format";
import EnhancementTag from "./EnhancementTag.vue";
import ItemArtIcon from "./ItemArtIcon.vue";

type ItemDetails = Pick<EquipmentInstance, "definitionId" | "rarity" | "slot" | "classes" | "minimumLevel" | "modifiers">
  & Partial<Pick<EquipmentInstance, "enhancementLevel">>;
const props = defineProps<{ item: ItemDetails; hideName?: boolean }>();
const presentation = computed(() => itemPresentation(props.item.definitionId));
const rarity = computed(() => rarityPresentation[props.item.rarity]);
const classes = computed(() => {
  if (classId.options.every((id) => props.item.classes.includes(id))) return "Todas as classes";
  return props.item.classes.map((id) => classPresentation[id].name).join(", ");
});
</script>

<template>
  <div class="flex gap-3">
    <span class="tile-icon grid size-12 shrink-0 place-items-center text-parchment" aria-hidden="true">
      <ItemArtIcon :definition-id="props.item.definitionId" :fallback="presentation.icon" :size="36" />
    </span>
    <div class="min-w-0 flex-1">
      <p v-if="!props.hideName" class="font-bold text-parchment wrap-anywhere">
        {{ presentation.name }} <EnhancementTag :level="props.item.enhancementLevel ?? 0" />
      </p>
      <p class="text-sm font-bold" :class="rarity.className">{{ rarity.name }}</p>
      <p class="text-sm text-ash">{{ slotPresentation[props.item.slot].name }}, nível {{ props.item.minimumLevel }}+</p>
      <p class="text-sm text-ash">{{ classes }}</p>
      <ul v-if="props.item.modifiers.length" class="mt-1 text-sm text-moss">
        <li v-for="(modifier, index) in props.item.modifiers" :key="index">{{ formatModifier(modifier) }}</li>
      </ul>
      <p v-else class="mt-1 text-sm text-ash">Sem bônus de atributos.</p>
    </div>
  </div>
</template>

<style scoped>
.tile-icon {
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}
</style>
