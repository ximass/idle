<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from "vue";
import { describeError } from "../api/client";
import QuestClaimDialog from "../dialogs/QuestClaimDialog.vue";
import QuestListDialog from "../dialogs/QuestListDialog.vue";
import { formatInteger } from "../format";
import { questTarget } from "../quests";
import { useActivitiesStore } from "../stores/activities";
import { useQuestsStore } from "../stores/quests";
import { useRosterStore } from "../stores/roster";
import PixelIcon from "./PixelIcon.vue";
import QuestReward from "./QuestReward.vue";

/**
 * Cartão "Missões" da tela Início (M4.06.e3): a missão atual da cadeia linear, o resumo da cadeia e o acesso à lista
 * completa. O servidor decide o estado e o progresso; a interface só reivindica quando ele marca a missão como pronta.
 */
const quests = useQuestsStore();
const activities = useActivitiesStore();
const roster = useRosterStore();

const loading = ref(false);
const failure = ref<string | null>(null);
const notice = ref<string | null>(null);
const listOpen = ref(false);
const claimOpen = ref(false);
const claimId = ref<string | null>(null);
const heading = ref<HTMLElement | null>(null);

async function load(): Promise<void> {
  loading.value = true;
  failure.value = null;
  try {
    await quests.load();
  } catch (error) {
    // Uma leitura que falha com a cadeia já na tela não a apaga: só a primeira leitura mostra o erro.
    if (quests.list === null) failure.value = describeError(error);
  } finally {
    loading.value = false;
  }
}

onMounted(load);

// O progresso conta o que já foi liquidado: uma sincronização de atividades pode adiantar a missão atual.
watch(() => activities.byCharacter, () => {
  if (quests.list !== null && !loading.value) quests.load().catch(() => undefined);
});

const current = computed(() => quests.current);
const target = computed(() => current.value?.state === "active" ? questTarget(current.value.id, roster.characters ?? []) : null);
const percent = computed(() => {
  const quest = current.value;
  return quest === null ? 0 : Math.round((quest.current / quest.target) * 100);
});

function startClaim(questId: string): void {
  listOpen.value = false;
  claimId.value = questId;
  claimOpen.value = true;
}

async function onClaimed(message: string): Promise<void> {
  notice.value = message;
  await nextTick();
  heading.value?.focus();
}
</script>

<template>
  <section class="quests pixel-frame" aria-labelledby="quests-title" data-testid="quests-card">
    <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
      <h2 id="quests-title" ref="heading" tabindex="-1" class="text-heading md:text-title">Missões</h2>
      <p v-if="quests.list" class="shrink-0 pt-1 text-sm font-bold text-parchment" data-testid="quests-summary">
        {{ quests.claimedCount }} de {{ quests.total }} concluídas
      </p>
    </div>

    <p v-if="quests.list === null && loading" role="status" class="mt-3 text-ash">Carregando missões…</p>
    <div v-else-if="quests.list === null" class="mt-3">
      <p v-if="failure" role="alert" class="text-ember">{{ failure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="load">Tentar de novo</button>
    </div>

    <template v-else>
      <div class="progress mt-3" role="progressbar" aria-label="Missões concluídas" :aria-valuenow="quests.claimedCount" aria-valuemin="0"
        :aria-valuemax="quests.total" :aria-valuetext="`${quests.claimedCount} de ${quests.total} missões`">
        <span v-for="quest in quests.quests" :key="quest.id" :class="{ filled: quest.state === 'claimed' }" />
      </div>

      <p v-if="notice" role="status" class="notice mt-3 text-sm" data-testid="quest-notice">{{ notice }}</p>

      <article v-if="current" class="current mt-4" :data-state="current.state" aria-labelledby="quest-current-title">
        <p class="text-sm text-ash">Missão {{ current.order }} de {{ quests.total }}</p>
        <h3 id="quest-current-title" class="font-sans text-base font-bold text-parchment">{{ current.title }}</h3>
        <p class="text-sm text-bone">{{ current.description }}</p>

        <div class="mt-3 flex items-center gap-3">
          <div class="bar" role="progressbar" :aria-label="`Progresso: ${current.title}`" :aria-valuenow="current.current" aria-valuemin="0"
            :aria-valuemax="current.target" :aria-valuetext="`${current.current} de ${current.target}`">
            <span :style="{ width: `${percent}%` }" />
          </div>
          <p class="shrink-0 text-sm font-bold text-parchment" data-testid="quest-progress">
            <span class="sr-only">Progresso: </span>{{ formatInteger(current.current) }}/{{ formatInteger(current.target) }}
          </p>
        </div>

        <p class="mt-3 text-sm font-bold text-ash">Recompensa</p>
        <QuestReward :reward="current.reward" class="mt-1" />

        <button v-if="current.state === 'claimable'" type="button" class="btn btn-primary pixel-frame mt-4"
          aria-haspopup="dialog" @click="startClaim(current.id)">
          <PixelIcon name="check" />
          Receber recompensa
        </button>
        <template v-else>
          <RouterLink v-if="target" :to="target.to" class="btn btn-secondary pixel-frame mt-3">{{ target.label }}</RouterLink>
          <p class="mt-3 text-sm text-ash">
            O progresso conta o que o servidor já liquidou: uma atividade em andamento só avança a missão depois de terminar ou sincronizar.
          </p>
        </template>
      </article>
      <p v-else-if="quests.finished" class="mt-4 text-sm text-ash" data-testid="quests-finished">
        Todas as {{ quests.total }} missões da cadeia foram concluídas.
      </p>

      <button type="button" class="link-button mt-3" aria-haspopup="dialog" @click="listOpen = true">Ver todas as missões</button>
    </template>
  </section>
  <!-- Fora da moldura: o clip-path dela não deve cortar os diálogos. -->
  <QuestListDialog v-model:open="listOpen" @claim="startClaim" />
  <QuestClaimDialog v-model:open="claimOpen" :quest-id="claimId" @done="onClaimed" />
</template>

<style scoped>
.quests {
  --frame-fill: var(--color-crypt);
  --frame-line: var(--color-iron-strong);
  padding: clamp(1rem, 3vw, 1.5rem);
}

.quests h2:focus {
  outline: none;
}

.link-button {
  min-height: 2.75rem;
  color: var(--color-gold);
  font-weight: 700;
  text-decoration: underline;
  text-underline-offset: 4px;
}

.link-button:hover {
  color: var(--color-gold-bright);
}

.progress {
  display: grid;
  grid-auto-columns: minmax(0, 1fr);
  grid-auto-flow: column;
  gap: 3px;
}

.progress span {
  height: 0.5rem;
  background: var(--color-iron);
}

.progress span.filled {
  background: var(--color-moss);
}

.current {
  padding: 0.75rem;
  background: var(--color-slate);
  border-left: 3px solid var(--color-gold);
}

.bar {
  flex: 1;
  height: 0.5rem;
  background: var(--color-iron);
}

.bar span {
  display: block;
  height: 100%;
  background: var(--color-gold);
}

.notice {
  padding: 0.5rem 0.75rem;
  border-left: 3px solid var(--color-moss);
  background: var(--color-slate);
}
</style>
