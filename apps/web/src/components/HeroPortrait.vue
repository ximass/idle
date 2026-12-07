<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { classPresentation } from "../content/labels";
import { equippedBy } from "../equipment";
import { useInventoryStore } from "../stores/inventory";
import CharacterSprite from "./CharacterSprite.vue";

const props = defineProps<{ character: Character; variant?: "roster" | "profile" | "equipment" }>();
const inventory = useInventoryStore();
const appearance = computed(() => [...equippedBy(inventory.inventory, props.character.id).values()]);
</script>

<template>
  <div class="hero-portrait" :class="variant ?? 'profile'">
    <CharacterSprite :class-id="character.classId" :equipment="appearance"
      :label="`Visual de ${classPresentation[character.classId].name}`" />
  </div>
</template>

<style scoped>
.hero-portrait {
  position: relative;
  display: grid;
  place-items: center;
  isolation: isolate;
  min-width: 0;
  min-height: 8.5rem;
  overflow: hidden;
  background: radial-gradient(ellipse at 50% 75%, #87765055, transparent 62%);
}

.hero-portrait::before {
  position: absolute;
  z-index: -1;
  inset: auto auto 16% 50%;
  width: 54%;
  max-width: 7rem;
  height: 17%;
  translate: -50%;
  border: 1px solid #a68f624f;
  border-radius: 50%;
  background: #1619179e;
  content: "";
}

.hero-portrait :deep(.sprite) {
  position: absolute;
  bottom: 12%;
  left: 50%;
  translate: -50%;
  transform-origin: bottom center;
  filter: drop-shadow(0 0.2rem 0.24rem #090a0bba);
}

.hero-portrait.roster { min-height: 9rem; }
.hero-portrait.equipment { min-height: 11rem; }
.hero-portrait.equipment :deep(.sprite) { scale: 1.28; }
.hero-portrait.profile :deep(.sprite) { scale: 0.76; }

@media (width >= 64rem) {
  .hero-portrait.equipment { min-height: 15rem; }
  .hero-portrait.equipment :deep(.sprite) { scale: 1.7; }
  .hero-portrait.roster { min-height: 11rem; }
  .hero-portrait.roster :deep(.sprite) { scale: 1.18; }
}
</style>
