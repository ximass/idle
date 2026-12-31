<script setup lang="ts">
import EnhancementTag from "./EnhancementTag.vue";

/** Três linhas de altura fixa de um item nas listas compactas: nome, raridade com detalhes e uma observação. */
defineProps<{
  name: string;
  level: number;
  rarity: { readonly name: string; readonly className: string };
  meta: string;
  extra?: string | undefined;
  tone?: "moss" | "gold" | undefined;
  extraTestid?: string | undefined;
}>();
</script>

<template>
  <span class="item-text">
    <span class="title">
      <span class="clip font-bold text-parchment" :title="name">{{ name }}</span>
      <EnhancementTag :level="level" />
    </span>
    <span class="clip line" :title="`${rarity.name}, ${meta}`">
      <span class="font-bold" :class="rarity.className">{{ rarity.name }}</span>, <span class="text-ash">{{ meta }}</span>
    </span>
    <span v-if="extra" class="clip line" :class="tone === 'gold' ? 'text-gold' : 'text-moss'" :title="extra" :data-testid="extraTestid">{{ extra }}</span>
  </span>
</template>

<style scoped>
.item-text { display: flex; min-width: 0; flex: 1; flex-direction: column; justify-content: center; }
.title { display: flex; min-width: 0; align-items: center; gap: .3rem; line-height: 1.15; font-size: .9375rem; }
.title > :last-child:not(:first-child) { flex: none; }
.clip { display: block; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.line { font-size: .78rem; line-height: 1rem; }
</style>
