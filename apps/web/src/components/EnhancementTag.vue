<script setup lang="ts">
/** Nível de aprimoramento "+N" ao lado do nome do item; nada para itens sem aprimoramento. */
defineProps<{ level: number }>();
</script>

<template>
  <span v-if="level > 0" class="enhancement-tag whitespace-nowrap font-bold text-gold" :title="`Aprimorado +${level}`">+{{ level }}</span>
</template>
