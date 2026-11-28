<script setup lang="ts">
import { type Character, type EquipmentSlot, equipmentSlot } from "@medieval-rpg/contracts";
import { computed, ref } from "vue";
import { itemPresentation, slotPresentation } from "../content/labels";
import SlotDialog from "../dialogs/SlotDialog.vue";
import { equippedBy } from "../equipment";
import { useInventoryStore } from "../stores/inventory";
import PixelIcon from "./PixelIcon.vue";

const props = defineProps<{ character: Character }>();
const inventory = useInventoryStore();

const equipped = computed(() => equippedBy(inventory.inventory, props.character.id));
function unavailableIn(slot: EquipmentSlot): boolean {
  return (inventory.inventory?.unavailableEquipment ?? [])
    .some(({ equipped: holder }) => holder?.characterId === props.character.id && holder.slot === slot);
}

const slots = computed(() => equipmentSlot.options.map((slot) => {
  const item = equipped.value.get(slot);
  if (item === undefined && unavailableIn(slot)) return { slot, itemName: "Item indisponível", icon: slotPresentation[slot].icon };
  const presentation = item === undefined ? null : itemPresentation(item.definitionId);
  return { slot, itemName: presentation?.name ?? null, icon: presentation?.icon ?? slotPresentation[slot].icon };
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
    <ul class="mt-3 grid gap-2 sm:grid-cols-2">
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
            <span v-if="entry.itemName" class="block truncate font-bold text-parchment">{{ entry.itemName }}</span>
            <span v-else class="block text-ash">Vazio</span>
          </span>
        </button>
      </li>
    </ul>
    <SlotDialog v-model:open="dialogOpen" :character="props.character" :slot-id="selected" />
  </div>
</template>

<style scoped>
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
