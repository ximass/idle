<script setup lang="ts">
const threshold = defineModel<number | "">({ required: true });
defineProps<{ disabled?: boolean }>();
</script>

<template>
  <label class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ash">
    <span>Usar poção com vida em</span>
    <span class="inline-flex items-center gap-2">
      <input
        v-model.number="threshold"
        type="number"
        inputmode="numeric"
        min="1"
        max="100"
        step="1"
        required
        :disabled="disabled"
        aria-label="Limiar de vida para usar poção (%)"
        class="min-h-11 w-16 border border-iron-strong bg-ink px-2 text-base text-bone"
      >
      <span>% ou menos</span>
    </span>
  </label>
</template>
