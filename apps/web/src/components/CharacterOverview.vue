<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { classPresentation } from "../content/labels";
import { formatDecimal } from "../format";
import ClassSigil from "./ClassSigil.vue";
import ResourceBar from "./ResourceBar.vue";

defineProps<{ character: Character; compact?: boolean }>();
</script>

<template>
  <header class="flex items-center gap-4" :class="{ 'mt-3': !compact }">
    <ClassSigil :class-id="character.classId" :size="compact ? 'sm' : 'lg'" />
    <div class="min-w-0">
      <h2 class="break-words" :class="compact ? 'text-[clamp(1.45rem,3vw,2rem)] leading-[1.1]' : 'text-title md:text-[2.5rem]'">
        {{ character.name }}
      </h2>
      <p class="text-ash">
        {{ classPresentation[character.classId].name }}, nível {{ character.level }}
        <span class="whitespace-nowrap">({{ formatDecimal(character.experience) }} XP)</span>
      </p>
    </div>
  </header>

  <div class="grid gap-3" :class="compact ? 'mt-2.5 grid-cols-2' : 'mt-5 sm:grid-cols-2'">
    <ResourceBar label="Vida" tone="hp" :value="character.resources.hp" :max="character.attributes.secondaryStats.maxHp" />
    <ResourceBar label="Mana" tone="mp" :value="character.resources.mp" :max="character.attributes.secondaryStats.maxMp" />
  </div>
</template>
