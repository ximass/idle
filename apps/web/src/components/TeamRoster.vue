<script setup lang="ts">
import { characterSlots } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";
import CharacterStrip from "./CharacterStrip.vue";
import EmptySlot from "./EmptySlot.vue";

const emit = defineEmits<{ interact: [] }>();
const roster = useRosterStore();
const ui = useUiStore();
const entries = computed(() => characterSlots.map((slot) => ({ slot, character: roster.bySlot.get(slot) ?? null })));

function recruit(slot: number): void {
  emit("interact");
  ui.openRecruit(slot);
}
</script>

<template>
  <ul v-if="roster.characters" class="grid gap-3">
    <li v-for="entry in entries" :key="entry.slot">
      <CharacterStrip v-if="entry.character" :character="entry.character" @click="emit('interact')" />
      <EmptySlot v-else :slot-number="entry.slot" @recruit="recruit" />
    </li>
  </ul>
  <p v-else class="text-ash">Carregando a equipe…</p>
</template>
