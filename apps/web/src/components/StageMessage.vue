<script setup lang="ts">
import { campBackground } from "../composables/camp";

/** Aviso central sobre o cenário do acampamento: carregando, indisponível, não encontrado. */
defineProps<{ role?: "status" | "alert" }>();
</script>

<template>
  <div class="message-stage" :style="{ '--message-background': `url(${campBackground})` }">
    <div :role="role" class="message-card hud-card pixel-frame">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.message-stage {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: var(--hud-top-h) 1rem var(--dock-h);
  background: linear-gradient(rgb(11 13 22 / 0.6), rgb(11 13 22 / 0.8)), var(--message-background) center / cover no-repeat;
  image-rendering: pixelated;
}

.message-card {
  max-width: 30rem;
  padding: 1rem 1.25rem;
  image-rendering: auto;
}
</style>
