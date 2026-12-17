<script setup lang="ts">
import type { ClassId } from "@medieval-rpg/contracts";
import { computed } from "vue";

const props = defineProps<{ classId: ClassId }>();
// Degraus equivalentes aos materiais dos corpos equipáveis v2.
const materials = {
  warrior: ["#302b3c", "#49435a", "#777e99"],
  paladin: ["#302b3c", "#777e99", "#b3b9d0"],
  rogue: ["#30222a", "#56352e", "#825137"],
  archer: ["#242a22", "#39462d", "#7c914d"],
  mage: ["#2b1d34", "#69405d", "#99627e"],
  cleric: ["#453336", "#ad8964", "#e3bf8c"],
} as const;
const colors = computed(() => materials[props.classId]);
</script>

<template>
  <div class="support-arm" :style="{ '--seam': colors[0], '--sleeve': colors[1], '--edge': colors[2] }" aria-hidden="true">
    <i class="upper" /><i class="fore" /><span class="wrist" />
  </div>
</template>

<style scoped>
.support-arm {
  position: absolute;
  inset: 0;
  --dx: calc(var(--grip-x) - var(--support-back) - var(--shoulder-x));
  --dy: calc(var(--grip-y) + var(--support-down) - var(--shoulder-y));
  --wx: calc(var(--shoulder-x) + var(--dx) * cos(var(--profession-grip-angle)) - var(--dy) * sin(var(--profession-grip-angle)));
  --wy: calc(var(--shoulder-y) + var(--dx) * sin(var(--profession-grip-angle)) + var(--dy) * cos(var(--profession-grip-angle)));
  --ex: calc((var(--support-x) + var(--wx)) * .5 - 10px);
  --ey: calc((var(--support-y) + var(--wy)) * .5 + 10px);
}
i {
  position: absolute;
  display: block;
  transform-origin: 0 50%;
  background: linear-gradient(var(--edge) 0 18%, var(--sleeve) 18% 68%, var(--seam) 68%);
  border: 1px solid var(--seam);
  border-radius: 2px;
}
.upper {
  --x: calc(var(--ex) - var(--support-x));
  --y: calc(var(--ey) - var(--support-y));
  left: var(--support-x);
  top: calc(var(--support-y) - 6px);
  width: calc(hypot(var(--x), var(--y)) + 3px);
  height: 12px;
  rotate: atan2(var(--y), var(--x));
}
.fore {
  --x: calc(var(--wx) - var(--ex));
  --y: calc(var(--wy) - var(--ey));
  left: var(--ex);
  top: calc(var(--ey) - 5px);
  width: calc(hypot(var(--x), var(--y)) + 2px);
  height: 10px;
  rotate: atan2(var(--y), var(--x));
}
.wrist { position: absolute; left: var(--wx); top: var(--wy); }
</style>
