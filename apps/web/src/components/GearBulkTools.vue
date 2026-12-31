<script setup lang="ts">
import type { EquipmentRarity } from "@medieval-rpg/contracts";
import { rarityOrder } from "../capital";
import { rarityPresentation } from "../content/labels";

/** Busca, raridade e seleção em massa das listas de venda e reciclagem. O texto de estado e a ação principal vêm por slot. */
const query = defineModel<string>("query", { required: true });
const rarity = defineModel<EquipmentRarity | "all">("rarity", { required: true });
defineProps<{ bulkCount: number; canClear: boolean; skipsEnhanced: boolean }>();
const emit = defineEmits<{ bulk: []; clear: [] }>();
</script>

<template>
  <div class="tools">
    <div class="filters">
      <input v-model="query" type="search" class="field search" aria-label="Buscar equipamento por nome" placeholder="Buscar equipamento…">
      <select v-model="rarity" class="field rarity" aria-label="Filtrar por raridade">
        <option value="all">Raridades</option>
        <option v-for="id in rarityOrder" :key="id" :value="id">{{ rarityPresentation[id].name }}</option>
      </select>
    </div>
    <div class="action-bar pixel-frame">
      <p class="status" role="status" aria-live="polite"><slot /></p>
      <div class="buttons">
        <button type="button" class="btn btn-secondary pixel-frame bulk" :disabled="bulkCount === 0" @click="emit('bulk')">
          <span>Selecionar {{ bulkCount }}</span>
          <small v-if="skipsEnhanced">sem aprimorados</small>
        </button>
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="!canClear" @click="emit('clear')">Limpar</button>
        <slot name="action" />
      </div>
    </div>
  </div>
</template>

<style scoped>
.tools { display: grid; gap: .2rem; margin-top: .125rem; }
.filters { display: flex; gap: .375rem; }
.filters .field { min-height: 2.25rem; padding-block: .2rem; font-size: .875rem; }
.search { min-width: 0; flex: 1; }
.rarity { flex: 0 0 8.25rem; min-width: 0; }
.action-bar {
  --frame-fill: var(--color-crypt);
  --frame-line: var(--color-gold);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: .15rem .5rem;
  padding: .2rem .35rem;
}
.status { min-width: 0; flex: 1 1 14rem; font-size: .8125rem; line-height: 1rem; }
.buttons { display: flex; flex: 1 1 auto; justify-content: flex-end; gap: .25rem; }
.buttons :deep(.btn) { flex: 1 1 auto; min-height: 2.25rem; padding: .1rem .3rem; font-size: .8125rem; line-height: 1; }
.bulk { flex-direction: column; gap: 0; }
.bulk small { font-size: .6875rem; font-weight: 400; }
</style>
