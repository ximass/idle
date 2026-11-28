<script setup lang="ts">
import type { ClassId } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { classPresentation } from "../content/labels";
import PixelIcon from "./PixelIcon.vue";

const props = withDefaults(defineProps<{ classId: ClassId; size?: "sm" | "lg" }>(), { size: "sm" });
const icon = computed(() => classPresentation[props.classId].icon);
</script>

<template>
  <span
    class="sigil pixel-frame grid shrink-0 place-items-center text-gold"
    :class="props.size === 'lg' ? 'size-18' : 'size-12'"
    aria-hidden="true"
  >
    <PixelIcon :name="icon" :size="props.size === 'lg' ? 48 : 24" />
  </span>
</template>

<style scoped>
.sigil {
  --frame-fill: var(--color-ink);
  --frame-line: var(--color-iron-strong);
}
</style>
