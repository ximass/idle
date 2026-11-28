<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { classPresentation } from "../content/labels";
import ActivityStatus from "./ActivityStatus.vue";
import ClassSigil from "./ClassSigil.vue";
import ResourceBar from "./ResourceBar.vue";

const props = defineProps<{ character: Character }>();
const className = computed(() => classPresentation[props.character.classId].name);
const points = computed(() => props.character.attributes.availablePoints);
</script>

<template>
  <RouterLink
    :to="{ name: 'character', params: { id: props.character.id } }"
    class="strip pixel-frame block p-3 hover:[--frame-line:var(--color-gold)]"
  >
    <div class="flex items-center gap-3">
      <ClassSigil :class-id="props.character.classId" />
      <div class="min-w-0 flex-1">
        <p class="truncate font-display text-heading text-parchment">{{ props.character.name }}</p>
        <p class="text-sm text-ash">{{ className }}, nível {{ props.character.level }}</p>
      </div>
    </div>
    <div class="mt-3 grid gap-2">
      <ResourceBar label="Vida" tone="hp" :value="props.character.resources.hp" :max="props.character.attributes.secondaryStats.maxHp" />
      <ResourceBar label="Mana" tone="mp" :value="props.character.resources.mp" :max="props.character.attributes.secondaryStats.maxMp" />
    </div>
    <div class="mt-3 border-t border-iron pt-2">
      <ActivityStatus :character-id="props.character.id" />
    </div>
    <p v-if="points > 0" class="mt-2 text-sm font-bold text-gold">
      {{ points === 1 ? "1 ponto livre" : `${points} pontos livres` }}
    </p>
  </RouterLink>
</template>
