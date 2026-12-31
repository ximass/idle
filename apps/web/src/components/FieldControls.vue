<script setup lang="ts">
import PixelIcon from "./PixelIcon.vue";

defineProps<{ zoom: number; minimum: number; following: boolean }>();
defineEmits<{ zoom: [value: number]; recenter: [] }>();
</script>

<template>
  <div class="field-controls" role="group" aria-label="Câmera">
    <button type="button" class="field-button hud-card pixel-frame" aria-label="Aumentar zoom" title="Aumentar zoom"
      :disabled="zoom >= 3" @click="$emit('zoom', zoom + 1)">
      <PixelIcon name="plus" />
    </button>
    <span class="field-zoom" aria-live="polite"><span class="sr-only">Zoom </span>{{ zoom }}×</span>
    <button type="button" class="field-button hud-card pixel-frame" aria-label="Diminuir zoom" title="Diminuir zoom"
      :disabled="zoom <= minimum" @click="$emit('zoom', zoom - 1)">
      <PixelIcon name="minus" />
    </button>
    <button type="button" class="field-button hud-card pixel-frame" aria-label="Centralizar no herói" title="Centralizar no herói"
      :disabled="following" @click="$emit('recenter')">
      <PixelIcon name="target" />
    </button>
  </div>
</template>

<style scoped>
.field-controls {
  display: grid;
  justify-items: center;
  gap: .25rem;
  pointer-events: auto;
}
.field-button {
  display: grid;
  width: 2.75rem;
  height: 2.75rem;
  place-items: center;
  color: var(--color-parchment);
  cursor: pointer;
}
.field-button:disabled { color: var(--color-iron-strong); cursor: default; }
.field-zoom {
  min-width: 2.75rem;
  background: rgb(21 25 29 / .86);
  color: var(--color-parchment);
  font-size: .875rem;
  font-weight: 700;
  line-height: 1.5;
  text-align: center;
}
</style>
