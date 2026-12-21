<script setup lang="ts">
import merchant from "../assets/capital-v2/merchant.png";
import recipeVendor from "../assets/capital-v2/recipe-vendor.png";
import smith from "../assets/capital-v2/smith.png";

const sprites = { ferreiro: smith, mercador: merchant, receitas: recipeVendor } as const;
defineProps<{ npc: keyof typeof sprites }>();
</script>

<template>
  <img class="npc-sprite" :src="sprites[npc]" width="60" height="64" alt="" draggable="false">
</template>

<style scoped>
.npc-sprite { display: block; width: 100%; height: auto; image-rendering: pixelated; transform-origin: center bottom; }
@media (prefers-reduced-motion: no-preference) {
  .npc-sprite { animation: npc-breathe 5.6s steps(1, end) infinite; }
  @keyframes npc-breathe {
    0%, 70%, 100% { transform: none; }
    43% { transform: scaleY(1.016); }
  }
}
</style>
