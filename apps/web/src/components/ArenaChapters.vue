<script setup lang="ts" generic="T extends string">
defineProps<{ label: string; options: readonly { value: T; label: string }[] }>();
const selected = defineModel<T>({ required: true });
</script>

<template>
  <nav class="arena-chapters" :aria-label="label">
    <button v-for="item in options" :key="item.value" type="button"
      :aria-current="selected === item.value ? 'page' : undefined" @click="selected = item.value">{{ item.label }}</button>
  </nav>
</template>

<style scoped>
.arena-chapters { display:flex; gap:2px; border-bottom:1px solid var(--color-iron); margin-bottom:.45rem; }
button { flex:1 1 0; min-width:0; min-height:2.6rem; padding:0 .15rem; color:var(--color-ash); font-weight:700; }
button:hover,button:focus-visible { color:var(--color-parchment); background:var(--color-crypt); }
button[aria-current] { color:var(--color-gold); background:var(--color-crypt); box-shadow:inset 0 -3px var(--color-gold); }
</style>
