<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { useRouter } from "vue-router";
import { describeError } from "./api/client";
import { useActivitiesStore } from "./stores/activities";
import { useBadgesStore } from "./stores/badges";
import { useCapitalStore } from "./stores/capital";
import { useInventoryStore } from "./stores/inventory";
import { useMarketStore } from "./stores/market";
import { useProfessionsStore } from "./stores/professions";
import { useQuestsStore } from "./stores/quests";
import { useRosterStore } from "./stores/roster";
import { useSessionStore } from "./stores/session";

const session = useSessionStore();
const router = useRouter();
const failure = ref<string | null>(null);

async function restore(): Promise<void> {
  failure.value = null;
  try {
    await session.restore();
  } catch (error) {
    failure.value = describeError(error);
  }
}

// Ao perder a sessão, descarta os dados da conta e volta ao acesso.
watch(() => session.status, async (status, previous) => {
  if (status === "anonymous") {
    useRosterStore().reset();
    useInventoryStore().reset();
    useActivitiesStore().reset();
    useProfessionsStore().reset();
    useCapitalStore().reset();
    useMarketStore().reset();
    useQuestsStore().reset();
    useBadgesStore().reset();
    await router.replace({ name: "auth" });
  } else if (status === "authenticated" && previous === "restoring") {
    const target = router.currentRoute.value;
    if (target.meta.guest) await router.replace({ name: "home" });
  }
});

onMounted(restore);
</script>

<template>
  <div v-if="session.status === 'restoring'" class="grid min-h-dvh place-items-center px-4 text-center">
    <div v-if="failure" role="alert" class="max-w-sm">
      <h1 class="text-heading">Sem resposta do servidor</h1>
      <p class="mt-2 text-ash">{{ failure }}</p>
      <button type="button" class="btn btn-primary pixel-frame mt-5" @click="restore">Tentar de novo</button>
    </div>
    <p v-else class="text-ash" aria-live="polite">Carregando sua conta…</p>
  </div>
  <RouterView v-else />
</template>
