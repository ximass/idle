<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { Quest } from "@medieval-rpg/contracts";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import PixelIcon from "../components/PixelIcon.vue";
import QuestReward from "../components/QuestReward.vue";
import { formatInteger } from "../format";
import { questTarget } from "../quests";
import { useQuestsStore } from "../stores/quests";
import { useRosterStore } from "../stores/roster";

/** Lista completa da cadeia de missões, na ordem. Quem reivindica é o diálogo de confirmação, aberto por `claim`. */
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ claim: [questId: string] }>();

const quests = useQuestsStore();
const roster = useRosterStore();

// Abra a etapa atual; a cadeia continua acessível pelo índice sem empilhar dez cartões.
const selectedId = ref("");
watch([open, () => quests.current?.id, () => quests.quests.length], () => {
  if (open.value) selectedId.value = quests.current?.id ?? quests.quests.at(-1)?.id ?? "";
}, { immediate: true });
const selected = computed(() => quests.quests.filter(q => q.id === selectedId.value));
const target = computed(() => {
  const quest = selected.value[0];
  return quest?.state === "active" ? questTarget(quest.id, roster.characters ?? []) : null;
});
const stateLabels: Readonly<Record<Quest["state"], string>> = {
  locked: "Bloqueada",
  active: "Em andamento",
  claimable: "Pronta para receber",
  claimed: "Concluída",
};
</script>

<template>
  <AdaptiveDialog
    v-model:open="open"
    title="Missões"
    :description="`${quests.claimedCount} de ${quests.total} concluídas. Uma missão por vez, em ordem. O progresso conta o que o servidor já liquidou.`"
  >
    <p v-if="quests.quests.length === 0" role="status" class="text-ash">Nenhuma missão disponível agora.</p>
    <label v-if="quests.quests.length" class="mb-3 grid gap-1 text-sm text-ash">
      Escolher missão
      <select v-model="selectedId" class="field">
        <option v-for="quest in quests.quests" :key="quest.id" :value="quest.id">{{ quest.order }}. {{ quest.title }} · {{ stateLabels[quest.state] }}</option>
      </select>
    </label>
    <ol v-if="selected.length" class="grid gap-3" aria-label="Cadeia de missões">
      <li v-for="quest in selected" :key="quest.id" class="quest" :class="quest.state" :data-state="quest.state"
        :aria-current="quest.state === 'active' || quest.state === 'claimable' ? 'step' : undefined">
        <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <p class="min-w-0 font-bold" :class="quest.state === 'claimed' ? 'text-ash' : 'text-parchment'">
            <span class="text-ash">{{ quest.order }}.</span> {{ quest.title }}
          </p>
          <p class="state inline-flex items-center gap-1 text-sm font-bold">
            <PixelIcon v-if="quest.state === 'claimed'" name="check" :size="12" />
            <PixelIcon v-else-if="quest.state === 'locked'" name="keep" :size="12" />
            {{ stateLabels[quest.state] }}
          </p>
        </div>
        <p class="text-sm text-ash">{{ quest.description }}</p>
        <p class="mt-1 text-sm">
          <span class="text-ash">Progresso: </span>
          <strong class="text-bone">{{ formatInteger(quest.current) }}/{{ formatInteger(quest.target) }}</strong>
        </p>
        <QuestReward :reward="quest.reward" :label="`Recompensa de ${quest.title}`" class="mt-2" />
        <button v-if="quest.state === 'claimable'" type="button" class="btn btn-primary pixel-frame mt-3"
          @click="emit('claim', quest.id)">
          Receber recompensa
        </button>
        <RouterLink v-if="target" :to="target.to" class="btn btn-secondary pixel-frame mt-3" @click="open = false">
          {{ target.label }}
        </RouterLink>
      </li>
    </ol>
  </AdaptiveDialog>
</template>

<style scoped>
.quest {
  padding: 0.625rem 0.75rem;
  border-left: 3px solid var(--color-iron);
  background: var(--color-slate);
}

.quest.active,
.quest.claimable {
  border-left-color: var(--color-gold);
}

.quest.claimed {
  border-left-color: var(--color-moss);
}

.state {
  color: var(--color-ash);
}

.quest.claimed .state {
  color: var(--color-moss);
}

.quest.claimable .state,
.quest.active .state {
  color: var(--color-gold-bright);
}
</style>
