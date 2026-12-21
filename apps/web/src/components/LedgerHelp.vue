<script setup lang="ts">
import { ref } from "vue";
import AdaptiveDialog from "./AdaptiveDialog.vue";
defineProps<{ title: string }>();
const open = ref(false);
</script>
<template>
  <div class="ledger-help">
    <button type="button" class="help-trigger" aria-haspopup="dialog" @click="open = true">{{ title }}</button>
    <AdaptiveDialog v-model:open="open" :title="title"><slot /></AdaptiveDialog>
  </div>
</template>
<style scoped>
.help-trigger { min-height: 2rem; color: var(--color-gold); font-size: .875rem; font-weight: 700; text-decoration: underline; text-underline-offset: .2em; }
</style>
