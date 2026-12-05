<script setup lang="ts">
import { computed } from "vue";
import { type EncounterCategory, encounterCategories } from "../content/labels";
import PixelIcon from "./PixelIcon.vue";

/** Categoria do encontro (Comum, Elite ou Chefe): o ícone e o nome acompanham a cor, que nunca é o único indicador. */
const props = defineProps<{ category: EncounterCategory | undefined }>();
const presentation = computed(() => (props.category === undefined ? null : encounterCategories[props.category]));
</script>

<template>
  <span v-if="presentation !== null" class="chip" :class="props.category" :data-category="props.category">
    <PixelIcon :name="presentation.icon" :size="12" />
    {{ presentation.name }}
  </span>
</template>

<style scoped>
.chip {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0 0.375rem;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-ash);
  font-size: 0.75rem;
  font-weight: 700;
  line-height: 1.5;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  white-space: nowrap;
}

.chip.elite {
  border-color: var(--color-gold);
  color: var(--color-gold-bright);
}

.chip.boss {
  border-color: var(--color-blood);
  color: var(--color-ember);
}
</style>
