<script setup lang="ts">
import { characterSlots } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { useRosterStore } from "../stores/roster";
import { useUiStore } from "../stores/ui";
import CharacterStrip from "./CharacterStrip.vue";
import EmptySlot from "./EmptySlot.vue";

const roster = useRosterStore();
const ui = useUiStore();
const entries = computed(() => characterSlots.map((slot) => ({ slot, character: roster.bySlot.get(slot) ?? null })));
</script>

<template>
  <ul v-if="roster.characters" class="grid gap-3">
    <li v-for="entry in entries" :key="entry.slot">
      <CharacterStrip v-if="entry.character" :character="entry.character" />
      <EmptySlot v-else :slot-number="entry.slot" @recruit="ui.openRecruit" />
    </li>
  </ul>
  <p v-else class="text-ash">Carregando a equipe…</p>
</template>
