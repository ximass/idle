<script setup lang="ts">
/** Mesmos encaixes do `StageFrame`, empilhados numa coluna: para quando o conteúdo aparece num painel, não no palco. */
defineProps<{ backdrop?: string | undefined; drawerLabel?: string }>();
</script>

<template>
  <div class="grid gap-3">
    <slot name="overlay" />
    <slot name="scene" />
    <slot name="bar" />
    <slot name="drawer" />
  </div>
</template>
