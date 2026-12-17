<script setup lang="ts">
import type { ClassId, EquipmentAppearance } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { characterLayers, characterTextures, spriteFrame } from "../content/character-sprite";

const props = defineProps<{ classId: ClassId; equipment: EquipmentAppearance; label: string }>();
const layers = computed(() => characterLayers(props.classId, props.equipment));
function transform(layer: (typeof layers.value)[number]): string {
  const scale = layer.scale ?? 1;
  if (!layer.rotation) return `scale(${2 * scale})`;
  const [px,py] = layer.rotation.pivot;
  const x = px - layer.x, y = py - layer.y;
  return `translate(${x*2}px,${y*2}px) rotate(${layer.rotation.degrees}deg) scale(${(layer.mirror?-2:2)*scale},${2*scale}) translate(${-x/scale}px,${-y/scale}px)`;
}
</script>

<template>
  <div class="sprite" role="img" :aria-label="label">
    <img
      v-for="layer in layers"
      :key="layer.texture"
      :src="characterTextures[layer.texture]"
      :style="{ left: `${layer.x / spriteFrame.width * 100}%`, top: `${layer.y / spriteFrame.height * 100}%`,
        transform: transform(layer) }"
      :data-layer="layer.label ?? layer.texture"
      alt=""
      draggable="false"
    >
  </div>
</template>

<style scoped>
.sprite { position: relative; width: 160px; height: 128px; }
.sprite img { position: absolute; max-width: none; transform: scale(2); transform-origin: top left; image-rendering: pixelated; }
</style>
