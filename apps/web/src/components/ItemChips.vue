<script setup lang="ts">
import { computed } from "vue";
import { itemPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import PixelIcon from "./PixelIcon.vue";

/** Lista compacta de itens com ícone, nome e quantidade (strings decimais da API). */
const props = defineProps<{ entries: readonly { readonly itemId: string; readonly quantity: string }[]; label: string }>();

const items = computed(() => props.entries.map(({ itemId, quantity }) => ({
  id: itemId, quantity: formatDecimal(quantity), ...itemPresentation(itemId),
})));
</script>

<template>
  <ul class="flex flex-wrap gap-2" :aria-label="props.label">
    <li v-for="item in items" :key="item.id" class="flex items-center gap-1.5 border border-iron bg-ink px-2 py-1 text-sm">
      <PixelIcon :name="item.icon" :size="24" class="text-parchment" />
      <span>{{ item.name }}</span>
      <span class="font-bold">×{{ item.quantity }}</span>
    </li>
  </ul>
</template>
