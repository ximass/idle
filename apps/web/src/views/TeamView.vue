<script setup lang="ts">
import TeamRoster from "../components/TeamRoster.vue";
</script>

<template>
  <div class="mx-auto max-w-3xl">
    <p class="max-w-[52ch] text-ash">Recrute até três personagens de classes distintas.</p>
    <div class="mt-5 md:[&_ul]:grid-cols-2 lg:[&_ul]:grid-cols-3">
      <TeamRoster />
    </div>
  </div>
</template>
