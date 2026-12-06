<script setup lang="ts">
import { type Character, type EquipmentSlot, equipmentSlot } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import { classPresentation, itemPresentation, slotPresentation } from "../content/labels";
import SlotDialog from "../dialogs/SlotDialog.vue";
import { equippedBy } from "../equipment";
import { useInventoryStore } from "../stores/inventory";
import CharacterSprite from "./CharacterSprite.vue";
import EnhancementTag from "./EnhancementTag.vue";
import PixelIcon from "./PixelIcon.vue";

const props = defineProps<{ character: Character }>();
const inventory = useInventoryStore();

const equipped = computed(() => equippedBy(inventory.inventory, props.character.id));
const appearance = computed(() => [...equipped.value.values()]);
function unavailableIn(slot: EquipmentSlot): boolean {
  return (inventory.inventory?.unavailableEquipment ?? [])
    .some(({ equipped: holder }) => holder?.characterId === props.character.id && holder.slot === slot);
}

const slots = computed(() => equipmentSlot.options.map((slot) => {
  const item = equipped.value.get(slot);
  if (item === undefined && unavailableIn(slot)) return { slot, itemName: "Item indisponível", icon: slotPresentation[slot].icon, enhancement: 0 };
  const presentation = item === undefined ? null : itemPresentation(item.definitionId);
  return {
    slot, itemName: presentation?.name ?? null, icon: presentation?.icon ?? slotPresentation[slot].icon,
    enhancement: item?.enhancementLevel ?? 0,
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
  <div>
    <p class="text-sm text-ash">O equipamento vale para as estratégias de PvE e de arena.</p>
    <div class="equipment-layout mt-3">
      <div class="equipment-preview pixel-frame">
        <CharacterSprite :class-id="character.classId" :equipment="appearance" :label="`Visual de ${classPresentation[character.classId].name}`" />
      </div>
      <ul class="grid min-w-0 gap-2 sm:grid-cols-2">
        <li v-for="entry in slots" :key="entry.slot">
          <button
            type="button"
            class="slot pixel-frame flex w-full items-center gap-3 p-2.5 text-left"
            :class="{ filled: entry.itemName }"
            @click="openSlot(entry.slot)"
          >
            <span class="grid size-12 shrink-0 place-items-center bg-ink" :class="entry.itemName ? 'text-parchment' : 'text-iron-strong'">
              <PixelIcon :name="entry.icon" />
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
    <SlotDialog v-model:open="dialogOpen" :character="props.character" :slot-id="selected" />
  </div>
</template>

<style scoped>
.equipment-layout { display: grid; align-items: start; gap: .75rem; }
.equipment-preview {
  --frame-fill: var(--color-crypt);
  position: relative;
  display: grid;
  min-height: 9rem;
  place-items: center;
  padding-block: .25rem .75rem;
}
.equipment-preview::after {
  position: absolute;
  bottom: .6rem;
  left: calc(50% - 2.5rem);
  width: 3.75rem;
  height: .65rem;
  border-radius: 50%;
  background: var(--color-ink);
  content: "";
}
.equipment-preview > * { z-index: 1; }
@media (width >= 64rem) {
  .equipment-layout { grid-template-columns: 10.5rem minmax(0, 1fr); }
  .equipment-preview { min-height: 12rem; }
  .equipment-preview::after { bottom: 1.95rem; }
}

.slot {
  --frame-fill: var(--color-slate);
  min-height: 4rem;
}

.slot:not(.filled) {
  --frame-fill: var(--color-crypt);
}

.slot:hover {
  --frame-line: var(--color-gold);
}
</style>
