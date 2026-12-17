<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from "vue";
import { formatAge } from "../age";
import { describeError } from "../api/client";
import { useActivitiesStore } from "../stores/activities";

/**
 * Indicador discreto da última atualização do servidor ("Atualizado há 12 s"). O polling e a presença continuam sendo a
 * fonte principal; o texto também é um atalho para atualizar agora. Só este componente reage ao relógio de 5 s.
 */
const activities = useActivitiesStore();
const now = ref(Date.now());
const failure = ref<string | null>(null);
let timer: ReturnType<typeof setInterval> | undefined;

onMounted(() => { timer = setInterval(() => { now.value = Date.now(); }, 5_000); });
onBeforeUnmount(() => clearInterval(timer));

async function refresh(): Promise<void> {
  if (activities.syncing) return;
  failure.value = null;
  try {
    await activities.sync();
    now.value = Date.now();
  } catch (error) {
    failure.value = describeError(error);
  }
}

function text(): string {
  if (activities.syncing) return "Atualizando…";
  if (activities.lastSyncedAt === null) return "Atualizar agora";
  return `Atualizado ${formatAge(now.value - activities.lastSyncedAt)}`;
}
</script>

<template>
  <span class="sync-stamp">
    <button type="button" class="stamp" data-testid="sync-stamp" :aria-disabled="activities.syncing ? 'true' : undefined" @click="refresh">{{ text() }}</button>
    <span v-if="failure" role="alert" class="text-sm text-ember">{{ failure }}</span>
  </span>
</template>

<style scoped>
.sync-stamp {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 0.5rem;
}

.stamp {
  min-height: 2.75rem;
  padding-inline: 0.25rem;
  color: var(--color-ash);
  font-size: 0.8125rem;
  text-decoration: underline dotted;
  text-underline-offset: 4px;
  cursor: pointer;
}

.stamp:hover,
.stamp:focus-visible {
  color: var(--color-bone);
}
</style>
