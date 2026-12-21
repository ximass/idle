<script setup lang="ts">
import { computed } from "vue";
import { skillArtFor } from "../content/skill-art";

const props = withDefaults(defineProps<{ skillId: string; size?: number }>(), { size: 24 });
const art = computed(() => skillArtFor(props.skillId));
</script>

<template>
  <svg
    class="pixelated shrink-0" viewBox="0 0 24 24" :width="size" :height="size" :data-skill-art="skillId"
    shape-rendering="crispEdges" aria-hidden="true" focusable="false"
  >
    <path :d="art.outline" fill="#332c33" />
    <path :d="art.face" :fill="art.color" />
    <path :d="art.gleam" fill="#fff0cf" fill-opacity=".62" />
  </svg>
</template>
