<script setup lang="ts">
defineProps<{ page: number; totalPages: number; label: string }>();
const emit = defineEmits<{ "update:page": [page: number] }>();
</script>

<template>
  <nav v-if="totalPages > 1" class="item-pagination" :aria-label="label">
    <button type="button" class="btn btn-secondary pixel-frame" :disabled="page <= 1" @click="emit('update:page', page - 1)">
      <span aria-hidden="true">‹</span> Anterior
    </button>
    <span class="item-pagination-status" aria-live="polite" aria-atomic="true">
      Página {{ page }} de {{ totalPages }}
    </span>
    <button type="button" class="btn btn-secondary pixel-frame" :disabled="page >= totalPages" @click="emit('update:page', page + 1)">
      Próxima <span aria-hidden="true">›</span>
    </button>
  </nav>
</template>

<style scoped>
.item-pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: .35rem .65rem;
  margin-block-start: .75rem;
  padding-block-start: .5rem;
  border-block-start: 1px solid var(--color-iron);
  font-size: .875rem;
}
.item-pagination button {
  min-height: 2.75rem;
  padding-inline: .55rem;
}
.item-pagination-status { color: var(--color-ash); font-variant-numeric: tabular-nums; }
</style>
