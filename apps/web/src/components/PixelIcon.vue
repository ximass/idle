<script setup lang="ts">
import { computed } from "vue";
import { type IconName, iconPath } from "./icons";

const props = withDefaults(defineProps<{ name: IconName; size?: 12 | 24 | 36 | 48 }>(), { size: 24 });
const path = computed(() => iconPath(props.name));
</script>

<template>
  <svg
    class="pixelated shrink-0"
    :width="props.size"
    :height="props.size"
    viewBox="0 0 12 12"
    aria-hidden="true"
    focusable="false"
  >
    <path :d="path" fill="currentColor" />
  </svg>
</template>
