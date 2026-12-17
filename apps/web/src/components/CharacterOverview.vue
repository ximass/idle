<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { classPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import ClassSigil from "./ClassSigil.vue";
import ResourceBar from "./ResourceBar.vue";

defineProps<{ character: Character; compact?: boolean; hud?: boolean }>();
</script>

<template>
  <div v-if="hud" class="hud-overview">
    <ClassSigil :class-id="character.classId" size="xs" />
    <div class="min-w-0">
      <p class="truncate font-bold text-parchment">
        {{ classPresentation[character.classId].name }}
        <span class="text-sm font-normal text-ash">Nível {{ character.level }}</span>
      </p>
      <div class="mt-0.5 grid grid-cols-2 gap-2">
        <ResourceBar label="Vida" tone="hp" :value="character.resources.hp" :max="character.attributes.secondaryStats.maxHp" />
        <ResourceBar label="Mana" tone="mp" :value="character.resources.mp" :max="character.attributes.secondaryStats.maxMp" />
      </div>
    </div>
  </div>
  <header v-else class="flex items-center gap-4" :class="{ 'mt-3': !compact }">
    <ClassSigil :class-id="character.classId" :size="compact ? 'sm' : 'lg'" />
    <div class="min-w-0">
      <h2 class="break-words" :class="compact ? 'text-[clamp(1.45rem,3vw,2rem)] leading-[1.1]' : 'text-title md:text-[2.5rem]'">
        {{ classPresentation[character.classId].name }}
      </h2>
      <p class="text-ash">
        Nível {{ character.level }}
        <span class="whitespace-nowrap">({{ formatDecimal(character.experience) }} XP)</span>
      </p>
    </div>
  </header>

  <div v-if="!hud" class="grid gap-3" :class="compact ? 'mt-2.5 grid-cols-2' : 'mt-5 sm:grid-cols-2'">
    <ResourceBar label="Vida" tone="hp" :value="character.resources.hp" :max="character.attributes.secondaryStats.maxHp" />
    <ResourceBar label="Mana" tone="mp" :value="character.resources.mp" :max="character.attributes.secondaryStats.maxMp" />
  </div>
</template>

<style scoped>
.hud-overview {
  display: grid;
  min-width: 0;
  grid-template-columns: auto minmax(0, 1fr);
  align-items: center;
  gap: 0.625rem;
  width: min(100%, 17rem);
}
</style>
