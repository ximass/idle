<script setup lang="ts">
import { computed } from "vue";
import { formatDecimal } from "../format";
import PixelIcon from "./PixelIcon.vue";

const props = defineProps<{ amount: string | null }>();
const text = computed(() => (props.amount === null ? "—" : formatDecimal(props.amount)));
</script>

<template>
  <p class="inline-flex shrink-0 items-center gap-1.5 font-bold text-gold">
    <PixelIcon name="coin" :size="24" />
    <span><span class="sr-only">Ouro: </span>{{ text }}</span>
  </p>
</template>
