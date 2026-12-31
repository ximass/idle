<script setup lang="ts">
import type { EquipmentRarity } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { rarityCounts, rarityRank } from "../capital";
import { rarityPresentation } from "../content/labels";

/** Quantos itens de cada raridade entram na operação, com destaque quando há Raro ou superior. */
const props = defineProps<{ rarities: readonly EquipmentRarity[] }>();
const counts = computed(() => rarityCounts(props.rarities));
const rare = computed(() => props.rarities.filter((rarity) => rarityRank(rarity) >= rarityRank("rare")).length);
</script>

<template>
  <div v-if="rarities.length" class="summary" :class="{ rare: rare > 0 }" data-testid="rarity-summary">
    <p>
      {{ rarities.length === 1 ? "1 equipamento" : `${rarities.length} equipamentos` }}:
      <template v-for="(entry, index) in counts" :key="entry.rarity">
        <template v-if="index > 0">, </template>
        <span class="font-bold" :class="rarityPresentation[entry.rarity].className">{{ entry.count }} {{ rarityPresentation[entry.rarity].name }}</span>
      </template>.
    </p>
    <p v-if="rare > 0" class="font-bold text-gold" data-testid="rare-warning">
      Atenção: {{ rare === 1 ? "1 item é Raro ou superior" : `${rare} itens são Raros ou superiores` }}.
    </p>
  </div>
</template>

<style scoped>
.summary { font-size: .875rem; line-height: 1.2rem; }
.summary.rare { padding: .25rem .5rem; border: 1px solid var(--color-gold); background: var(--color-slate); }
</style>
