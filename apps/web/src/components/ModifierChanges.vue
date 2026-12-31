<script setup lang="ts">
import type { ModifierChange } from "../format";

defineProps<{ changes: readonly ModifierChange[] }>();
</script>

<template>
  <!-- A vírgula é texto de verdade: o compilador do template descarta espaços entre elementos. -->
  <span v-if="!changes.length">sem alteração</span>
  <template v-for="(change, index) in changes" :key="change.key"><span class="whitespace-nowrap"
    :class="change.direction === 'gain' ? 'text-moss' : 'text-ember'">{{ change.text }}</span>{{ index < changes.length - 1 ? ", " : "" }}</template>
</template>
