<script setup lang="ts">
import type { Quest } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { itemPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import PixelIcon from "./PixelIcon.vue";
import ItemArtIcon from "./ItemArtIcon.vue";

/** Recompensa única de uma missão: ouro e pilhas, sempre com nome e ícone próprios (nunca só a cor). */
const props = defineProps<{ reward: Quest["reward"]; label?: string }>();

const entries = computed(() => [
  ...(props.reward.gold === "0" ? [] : [{ id: "gold", icon: "coin" as const, name: "Ouro", quantity: formatDecimal(props.reward.gold) }]),
  ...props.reward.stacks.map(({ itemId, quantity }) => ({
    id: itemId, icon: itemPresentation(itemId).icon, name: itemPresentation(itemId).name, quantity: formatDecimal(quantity),
  })),
]);
</script>

<template>
  <ul class="flex flex-wrap gap-2" :aria-label="props.label ?? 'Recompensa'">
    <li v-for="entry in entries" :key="entry.id" class="flex items-center gap-1.5 border border-iron bg-ink px-2 py-1 text-sm">
      <PixelIcon v-if="entry.id === 'gold'" name="coin" :size="24" class="text-gold" />
      <ItemArtIcon v-else :definition-id="entry.id" :fallback="entry.icon" :size="24" class="text-parchment" />
      <span>{{ entry.name }}</span>
      <span class="font-bold">×{{ entry.quantity }}</span>
    </li>
  </ul>
</template>
