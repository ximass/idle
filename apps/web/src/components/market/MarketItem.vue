<script setup lang="ts">
import { classId, type MarketListing, type MarketTradeEntry } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { classPresentation, itemPresentation, rarityPresentation, slotPresentation } from "../../content/labels";
import { formatModifier } from "../../format";
import EnhancementTag from "../EnhancementTag.vue";
import ItemArtIcon from "../ItemArtIcon.vue";

/**
 * Item de um anúncio ou de uma compra: pilha pelo `itemId` ou equipamento no estado congelado no anúncio. Com `detailed`,
 * o equipamento mostra espaço, nível, classes e atributos; sem a definição na versão do servidor (`available: false`)
 * os atributos ficam ocultos.
 */
const props = defineProps<{
  itemId: string | null;
  equipment: MarketListing["equipment"] | MarketTradeEntry["equipment"];
  detailed?: boolean;
}>();

const definitionId = computed(() => props.equipment?.definitionId ?? props.itemId ?? "");
const presentation = computed(() => itemPresentation(definitionId.value));
const rarity = computed(() => (props.equipment === null ? null : rarityPresentation[props.equipment.rarity]));
const enhancement = computed(() => {
  const { equipment } = props;
  if (equipment === null) return 0;
  return "enhancementLevel" in equipment ? equipment.enhancementLevel : 0;
});
const details = computed(() => {
  const { equipment } = props;
  if (equipment === null || !("available" in equipment)) return null;
  if (!equipment.available) return { available: false as const };
  const everyClass = classId.options.every((id) => equipment.classes.includes(id));
  return {
    available: true as const,
    slot: slotPresentation[equipment.slot].name,
    level: equipment.minimumLevel,
    classes: everyClass ? "Todas as classes" : equipment.classes.map((id) => classPresentation[id].name).join(", "),
    modifiers: equipment.modifiers.map(formatModifier),
  };
});
</script>

<template>
  <div class="flex min-w-0 gap-3">
    <span class="tile-icon grid size-12 shrink-0 place-items-center text-parchment" aria-hidden="true">
      <ItemArtIcon :definition-id="props.equipment?.definitionId ?? null" :fallback="presentation.icon" :size="36" />
    </span>
    <div class="min-w-0 flex-1">
      <p class="font-bold text-parchment wrap-anywhere">{{ presentation.name }} <EnhancementTag :level="enhancement" /></p>
      <p v-if="rarity" class="text-sm font-bold" :class="rarity.className">{{ rarity.name }}</p>
      <template v-if="detailed && details">
        <template v-if="details.available">
          <p class="text-sm text-ash">{{ details.slot }}, nível {{ details.level }}+</p>
          <p class="text-sm text-ash">{{ details.classes }}</p>
          <ul v-if="details.modifiers.length" class="mt-1 text-sm text-moss" aria-label="Atributos">
            <li v-for="(modifier, index) in details.modifiers" :key="index">{{ modifier }}</li>
          </ul>
          <p v-else class="mt-1 text-sm text-ash">Sem bônus de atributos.</p>
        </template>
        <p v-else class="mt-1 text-sm text-ash">Atributos indisponíveis nesta versão do jogo.</p>
      </template>
    </div>
  </div>
</template>

<style scoped>
.tile-icon {
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}
</style>
