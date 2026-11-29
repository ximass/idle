<script setup lang="ts">
import type { ClassId, EquipmentAppearance } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { characterLayers, characterTextures, spriteFrame } from "../content/character-sprite";

const props = defineProps<{ classId: ClassId; equipment: EquipmentAppearance; label: string }>();
const layers = computed(() => characterLayers(props.classId, props.equipment));
</script>

<template>
  <div class="sprite" role="img" :aria-label="label">
    <img
      v-for="layer in layers"
      :key="layer.texture"
      :src="characterTextures[layer.texture]"
      :style="{ left: `${layer.x / spriteFrame.width * 100}%`, top: `${layer.y / spriteFrame.height * 100}%` }"
      :data-layer="layer.texture"
      alt=""
      draggable="false"
    >
  </div>
</template>

<style scoped>
.sprite { position: relative; width: 160px; height: 128px; }
.sprite img { position: absolute; max-width: none; transform: scale(2); transform-origin: top left; image-rendering: pixelated; }
</style>
