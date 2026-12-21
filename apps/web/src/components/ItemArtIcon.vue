<script setup lang="ts">
import { computed } from "vue";
import { accessoryArtSprite } from "../content/accessory-art";
import { armorArtSprite } from "../content/armor-art";
import { handItemSprite } from "../content/character-sprite";
import PixelIcon from "./PixelIcon.vue";
import type { IconName } from "./icons";

const stacks = import.meta.glob<string>("../assets/items/stack-v2/*.png", { eager: true, import: "default" });
const props = defineProps<{ definitionId?: string | null; fallback: IconName; size?: 12 | 24 | 36 }>();
const sprite = computed(() => props.definitionId == null ? undefined
  : handItemSprite(props.definitionId) ?? accessoryArtSprite(props.definitionId) ?? armorArtSprite(props.definitionId)
    ?? stacks[`../assets/items/stack-v2/${props.definitionId}.png`]);
</script>

<template>
  <img
    v-if="sprite"
    class="item-art"
    :src="sprite"
    :width="props.size ?? 24"
    :height="props.size ?? 24"
    :style="{ '--item-art-size': `${props.size ?? 24}px` }"
    :data-item-art="props.definitionId"
    alt=""
  >
  <PixelIcon v-else :name="props.fallback" :size="props.size ?? 24" />
</template>

<style scoped>
.item-art {
  flex: none;
  inline-size: var(--item-art-size);
  block-size: var(--item-art-size);
  max-inline-size: 100%;
  object-fit: contain;
  image-rendering: pixelated;
}
</style>
