<script setup lang="ts" generic="T extends string">
import { useId } from "vue";

/** Filtro exclusivo em chips, no padrão de radiogroup usado pelo inventário. */
const model = defineModel<T>({ required: true });
defineProps<{ options: readonly { readonly id: T; readonly label: string }[]; label: string }>();
const name = useId();
</script>

<template>
  <div role="radiogroup" :aria-label="label" class="flex flex-wrap gap-2">
    <label v-for="option in options" :key="option.id" class="chip" :class="{ active: model === option.id }">
      <input v-model="model" class="sr-only" type="radio" :name="name" :value="option.id">
      {{ option.label }}
    </label>
  </div>
</template>

<style scoped>
.chip {
  display: inline-flex;
  min-height: 2.5rem;
  align-items: center;
  padding: 0 0.875rem;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-ash);
  font-weight: 700;
  cursor: pointer;
}

.chip:hover {
  color: var(--color-bone);
}

.chip.active {
  border-color: var(--color-gold);
  background: var(--color-slate);
  color: var(--color-parchment);
}

.chip:has(:focus-visible) {
  outline: 2px solid var(--color-gold-bright);
  outline-offset: 2px;
}
</style>
