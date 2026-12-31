<script setup lang="ts">
import type { ActivityPace } from "@medieval-rpg/contracts";
import { useId } from "vue";
import type { paceOptions } from "../pace";

defineProps<{ options: ReturnType<typeof paceOptions>; modelValue: ActivityPace; disabled?: boolean }>();
const emit = defineEmits<{ "update:modelValue": [pace: ActivityPace] }>();
const id = useId();
</script>

<template>
  <fieldset class="m-0 min-w-0 border-0 p-0" :disabled="disabled">
    <legend class="font-bold text-ash">Ritmo</legend>
    <div class="segments">
      <label v-for="option in options" :key="option.id" class="pace" :class="{ chosen: modelValue === option.id, locked: !option.open }">
        <input class="sr-only" type="radio" :name="id" :value="option.id" :checked="modelValue === option.id" :disabled="!option.open"
          :aria-labelledby="`${id}-${option.id}`" :aria-describedby="`${id}-${option.id}-text`" @change="emit('update:modelValue', option.id)">
        <span :id="`${id}-${option.id}`" class="grid">
          <span class="font-bold">{{ option.name }}</span>
          <span v-if="!option.open" class="text-xs text-ash">Nível {{ option.minimumLevel }}</span>
        </span>
      </label>
    </div>
    <ul class="mt-1 text-sm leading-tight text-ash">
      <li v-for="option in options" :id="`${id}-${option.id}-text`" :key="option.id" :class="{ 'text-bone': modelValue === option.id }">
        {{ option.name }}: {{ option.summary }}
      </li>
    </ul>
  </fieldset>
</template>

<style scoped>
.segments { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.25rem; margin-top: 0.125rem; }

.pace {
  display: grid;
  min-height: 2.75rem;
  place-content: center;
  cursor: pointer;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-ink);
  padding: 0.125rem;
  text-align: center;
  font-size: 0.875rem;
  line-height: 1.15;
}

.pace.chosen { border: 2px solid var(--color-gold); background: var(--color-crypt); color: var(--color-gold); }
.pace.locked { cursor: not-allowed; border-style: dashed; color: var(--color-ash); }
.pace:has(:focus-visible) { outline: 2px solid var(--color-gold-bright); outline-offset: 1px; }
</style>
