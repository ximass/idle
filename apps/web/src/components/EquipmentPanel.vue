<script setup lang="ts">
import type { Character, EquipmentSlot } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import { itemPresentation, rarityPresentation, slotPresentation } from "../content/labels";
import SlotDialog from "../dialogs/SlotDialog.vue";
import { equippedBy } from "../equipment";
import { useInventoryStore } from "../stores/inventory";
import EnhancementTag from "./EnhancementTag.vue";
import HeroPortrait from "./HeroPortrait.vue";
import ItemArtIcon from "./ItemArtIcon.vue";

const props = defineProps<{ character: Character }>();
const inventory = useInventoryStore();

const equipped = computed(() => equippedBy(inventory.inventory, props.character.id));
const displaySlots = ["head", "chest", "legs", "feet", "neck", "main-hand", "off-hand", "ring"] as const satisfies readonly EquipmentSlot[];
function unavailableIn(slot: EquipmentSlot): boolean {
  return (inventory.inventory?.unavailableEquipment ?? [])
    .some(({ equipped: holder }) => holder?.characterId === props.character.id && holder.slot === slot);
}

const slots = computed(() => displaySlots.map((slot) => {
  const item = equipped.value.get(slot);
  if (item === undefined && unavailableIn(slot)) return { slot, definitionId: null, itemName: "Item indisponível", icon: slotPresentation[slot].icon, enhancement: 0, rarity: null };
  const presentation = item === undefined ? null : itemPresentation(item.definitionId);
  return {
    slot, definitionId: item?.definitionId ?? null, itemName: presentation?.name ?? null, icon: presentation?.icon ?? slotPresentation[slot].icon,
    enhancement: item?.enhancementLevel ?? 0, rarity: item?.rarity ?? null,
  };
}));
const selected = ref<EquipmentSlot | null>(null);
const dialogOpen = ref(false);

function openSlot(slot: EquipmentSlot): void {
  selected.value = slot;
  dialogOpen.value = true;
}
</script>

<template>
  <div class="equipment-sheet">
    <div class="equipment-layout pixel-frame" data-testid="equipment-layout">
      <HeroPortrait :character="character" variant="equipment" class="equipment-preview" />
      <ul class="equipment-slots" aria-label="Espaços de equipamento">
        <li v-for="(entry, index) in slots" :key="entry.slot" class="min-w-0"
          :style="{ '--slot-column': index < 4 ? 1 : 3, '--slot-row': index % 4 + 1 }">
          <button
            type="button"
            class="slot pixel-frame"
            :class="{ filled: entry.itemName }"
            aria-haspopup="dialog"
            @click="openSlot(entry.slot)"
          >
            <span class="slot-icon" :class="entry.rarity ? rarityPresentation[entry.rarity].className : entry.itemName ? 'text-parchment' : 'text-ash'">
              <ItemArtIcon :definition-id="entry.definitionId" :fallback="entry.icon" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block text-sm text-ash">{{ slotPresentation[entry.slot].name }}</span>
              <span v-if="entry.itemName" class="flex items-baseline gap-1.5 font-bold text-parchment">
                <span class="min-w-0 truncate">{{ entry.itemName }}</span>
                <EnhancementTag :level="entry.enhancement" class="shrink-0" />
              </span>
              <span v-else class="block text-ash">Vazio</span>
            </span>
          </button>
        </li>
      </ul>
    </div>
    <p class="mt-3 text-sm text-ash">Abra um espaço para comparar e trocar a peça. O equipamento vale tanto no PvE quanto na Arena.</p>
    <SlotDialog v-model:open="dialogOpen" :character="props.character" :slot-id="selected" />
  </div>
</template>

<style scoped>
.equipment-sheet { container-type: inline-size; }
.equipment-layout { display: grid; align-items: stretch; gap: 0.65rem; padding: clamp(0.45rem, 2vw, 1rem); --frame-fill: radial-gradient(ellipse at center, #352e23, var(--color-crypt) 72%); }
.equipment-slots { display: grid; min-width: 0; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.4rem; margin: 0; }
.slot { display: flex; width: 100%; min-width: 0; min-height: 3.25rem; height: 100%; align-items: center; gap: 0.3rem; padding: 0.36rem; text-align: left; line-height: 1.14; --frame-fill: var(--color-slate); }
.slot:not(.filled) { --frame-fill: var(--color-crypt); }
.slot:hover { --frame-line: var(--color-gold); }
.slot-icon { display: grid; width: 1.55rem; height: 1.8rem; flex-shrink: 0; place-items: center; background: var(--color-ink); }
.slot-icon :deep(svg) { width: 1rem; height: 1rem; }
.slot .text-sm { font-size: 0.75rem; }
.slot .font-bold { font-size: 0.84rem; }

@container (width >= 42rem) {
  .equipment-layout { grid-template-areas: "layout"; }
  .equipment-layout > * { grid-area: layout; }
  .equipment-preview { width: 32%; justify-self: center; pointer-events: none; }
  .equipment-slots { grid-template-columns: minmax(0, 1fr) 32% minmax(0, 1fr); z-index: 1; }
  .equipment-slots li { grid-column: var(--slot-column); grid-row: var(--slot-row); }
  .slot { min-height: 4.15rem; padding: 0.55rem; gap: 0.65rem; }
  .slot-icon { width: 2.35rem; height: 2.35rem; }
  .slot-icon svg { width: 1.2rem; height: 1.2rem; }
  .slot .font-bold { font-size: 0.95rem; }
}

@container (width < 42rem) {
 .equipment-layout { gap:.3rem; padding:.3rem; }
 .equipment-preview { min-height:clamp(4.75rem, 13dvh, 8rem); }
 .equipment-layout > .equipment-preview.hero-portrait.equipment :deep(.sprite) { scale:.52; bottom:.15rem; }
 .slot { min-height:2.75rem; }
}
@media(height <= 44rem) and (min-width:48rem) { .slot { min-height:3rem; } .equipment-preview { min-height:10rem; } }
@container (width < 42rem) { .equipment-layout > .equipment-preview.hero-portrait { min-height:0; height:4.8rem; } }
@media(height <= 44rem) and (min-width:48rem) { .equipment-layout > .equipment-preview.hero-portrait.equipment { min-height:0; } .equipment-sheet .slot { min-height:2.85rem;padding:.2rem .4rem; } }
</style>
