<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { activityEndLabels, activityPlace, gatheringCycleEndsAt, scheduledStopAt } from "../activity";
import { describeError } from "../api/client";
import { classPresentation } from "../content/labels";
import { professionName, recipeName } from "../content/professions";
import { formatClock, formatClockTime, formatDecimal, formatShortDuration } from "../format";
import { useActivitiesStore } from "../stores/activities";
import ActivityResultList from "./ActivityResultList.vue";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import ItemChips from "./ItemChips.vue";

/** Coleta ou fabricação do personagem: andamento confirmado, encerramento e resultado (D-305, D-306). */
const props = defineProps<{ character: Character }>();
const activities = useActivitiesStore();

const current = computed(() => activities.byCharacter.get(props.character.id) ?? null);
const info = computed(() => current.value?.profession ?? null);
const open = computed(() => current.value !== null && current.value.finishedAt === null);
// O tipo vem da atividade: o servidor omite `profession` quando não consegue descrever o checkpoint.
const gathering = computed(() => (info.value?.kind ?? current.value?.kind) === "gathering");
const noun = computed(() => gathering.value ? "coleta" : "fabricação");
const crafting = computed(() => info.value?.kind === "crafting" ? info.value : null);
const gatheringInfo = computed(() => info.value?.kind === "gathering" ? info.value : null);
// Reserva remanescente persistida pelo servidor, não derivada da fila: cai a cada unidade concluída.
const reserved = computed(() => crafting.value?.reserved ?? null);
const hasReservation = computed(() => reserved.value !== null && (reserved.value.stacks.length > 0 || reserved.value.gold !== "0"));
const progressRatio = computed(() => {
  const queue = crafting.value;
  return queue === null || queue.units === 0 ? 0 : Math.min(1, queue.completedUnits / queue.units);
});

const stopOpen = ref(false);
const stopping = ref(false);
const stopFailure = ref<string | null>(null);
const syncFailure = ref<string | null>(null);

// A coleta nunca interrompe um ciclo iniciado: a parada agenda o encerramento para o fim do ciclo atual e a atividade
// segue aberta até lá. O servidor informa o instante em `stopMs`; o relógio abaixo só atualiza a contagem exibida.
const nowMs = ref(Date.now());
const stopAt = computed(() => open.value ? scheduledStopAt(current.value) : null);
const closing = computed(() => gathering.value && stopAt.value !== null);
const remainingMs = computed(() => stopAt.value === null ? 0 : stopAt.value - nowMs.value);
// Antes do pedido, estimativa do fim do ciclo atual com o ciclo informado pelo servidor.
const cycleEndsInMs = computed(() => {
  const entry = current.value;
  const endsAt = entry === null ? null : gatheringCycleEndsAt(entry, nowMs.value);
  return endsAt === null ? null : endsAt - nowMs.value;
});

let ticker: ReturnType<typeof setInterval> | undefined;
let lastAutoSync = 0;
function tick(): void {
  nowMs.value = Date.now();
  // Passado o instante agendado o servidor fecha a coleta na próxima consulta; tenta de tempos em tempos até fechar.
  if (closing.value && remainingMs.value <= -500 && nowMs.value - lastAutoSync >= 5_000 && !activities.syncing) {
    lastAutoSync = nowMs.value;
    void sync();
  }
}
watch(() => gathering.value && open.value && (closing.value || stopOpen.value), (running) => {
  clearInterval(ticker);
  ticker = undefined;
  if (!running) return;
  nowMs.value = Date.now();
  ticker = setInterval(tick, 1_000);
}, { immediate: true });
onBeforeUnmount(() => clearInterval(ticker));

async function stop(): Promise<void> {
  if (current.value === null) return;
  stopping.value = true;
  stopFailure.value = null;
  try {
    await activities.stop(current.value.id);
    stopOpen.value = false;
  } catch (error) {
    stopFailure.value = describeError(error);
  } finally {
    stopping.value = false;
  }
}

async function sync(): Promise<void> {
  syncFailure.value = null;
  try {
    await activities.sync();
  } catch (error) {
    syncFailure.value = describeError(error);
  }
}

function endedAt(): string {
  const entry = current.value;
  return entry === null ? "" : formatClock(new Date(Date.parse(entry.startedAt) + entry.processedMs).toISOString());
}
</script>

<template>
  <section v-if="current" aria-labelledby="profession-activity" class="grid gap-3">
    <template v-if="open">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 id="profession-activity" tabindex="-1" class="text-heading">
          {{ gathering ? "Coletando" : "Fabricando" }}<template v-if="info">: {{ activityPlace(current) }}</template>
        </h3>
        <p class="font-bold text-moss">{{ current.stopMs === null ? "Em andamento" : "Encerrando atividade" }}</p>
      </div>

      <p v-if="!info" role="status" class="border border-iron p-2.5 text-sm">
        O servidor não conseguiu descrever o andamento desta {{ noun }}. Sincronize mais tarde; parar a atividade
        continua disponível.
      </p>

      <dl class="grid grid-cols-2 gap-px border border-iron bg-iron min-[30rem]:grid-cols-4">
        <div v-if="gatheringInfo" class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Profissão</dt>
          <dd class="font-bold">{{ professionName(gatheringInfo.professionId) }}</dd>
        </div>
        <div v-if="gatheringInfo" class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Ciclos confirmados</dt>
          <dd class="font-bold">{{ gatheringInfo.completedCycles.toLocaleString("pt-BR") }}</dd>
        </div>
        <div v-if="crafting" class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Unidades confirmadas</dt>
          <dd class="font-bold">{{ crafting.completedUnits.toLocaleString("pt-BR") }} de {{ crafting.units.toLocaleString("pt-BR") }}</dd>
        </div>
        <div v-if="crafting" class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Duração da fila</dt>
          <dd class="font-bold">{{ formatShortDuration(crafting.durationMs) }}</dd>
        </div>
        <div class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Iniciada em</dt>
          <dd class="font-bold">{{ formatClock(current.startedAt) }}</dd>
        </div>
        <div class="bg-ink p-2.5">
          <dt class="text-sm text-ash">Limite em</dt>
          <dd class="font-bold">{{ current.expiresAt ? formatClock(current.expiresAt) : "12 horas" }}</dd>
        </div>
      </dl>

      <template v-if="crafting">
        <div
          class="bar"
          role="meter"
          aria-label="Unidades concluídas da fila"
          :aria-valuenow="crafting.completedUnits"
          aria-valuemin="0"
          :aria-valuemax="crafting.units"
        >
          <div class="fill" :style="{ width: `${progressRatio * 100}%` }" />
        </div>
        <ol class="grid gap-1 text-sm" aria-label="Fila de fabricação">
          <li v-for="(entry, index) in crafting.queue" :key="`${entry.recipeId}-${index}`">
            <span class="text-ash">{{ index + 1 }}.</span> {{ recipeName(entry.recipeId) }}
            <span class="font-bold">×{{ entry.quantity.toLocaleString("pt-BR") }}</span>
          </li>
        </ol>
        <section v-if="reserved" aria-labelledby="profession-reserved" class="grid gap-1.5">
          <h4 id="profession-reserved" class="font-bold text-ash">Reservado</h4>
          <template v-if="hasReservation">
            <ItemChips v-if="reserved.stacks.length" :entries="reserved.stacks" label="Insumos ainda reservados" />
            <p v-if="reserved.gold !== '0'" class="text-sm">
              Ouro reservado: <span class="font-bold text-gold">{{ formatDecimal(reserved.gold) }}</span>
            </p>
            <p class="text-sm text-ash">
              Cada unidade só consome o que precisa quando termina. O que sobrar da reserva volta à conta ao encerrar.
            </p>
          </template>
          <p v-else class="text-sm text-ash">Nada mais reservado: os insumos e o ouro da fila já foram consumidos.</p>
        </section>
      </template>

      <p v-if="closing && stopAt !== null" id="profession-closing" class="border border-moss p-2.5 text-sm">
        <template v-if="remainingMs > 0">
          A coleta termina ao fim do ciclo atual, às {{ formatClockTime(stopAt) }} (em {{ formatShortDuration(remainingMs) }}).
          O ciclo será entregue.
        </template>
        <template v-else>O ciclo atual terminou. Sincronize para ver o resultado e liberar {{ classPresentation[character.classId].name }}.</template>
      </p>

      <p class="text-sm text-ash">
        Progresso confirmado pelo servidor na última sincronização. A atividade continua enquanto o servidor a processa, também offline, até o limite.
      </p>

      <h4 class="mt-2 font-bold text-ash">Resultado confirmado até agora</h4>
      <ActivityResultList :result="current.result" />

      <p v-if="syncFailure" role="alert" class="text-ember">{{ syncFailure }}</p>
      <div class="flex flex-wrap gap-3">
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="activities.syncing" @click="sync">
          {{ activities.syncing ? "Sincronizando…" : "Sincronizar" }}
        </button>
        <button
          type="button"
          class="btn btn-danger pixel-frame"
          aria-haspopup="dialog"
          :disabled="closing"
          :aria-describedby="closing ? 'profession-closing' : undefined"
          @click="stopOpen = true"
        >
          Parar {{ noun }}
        </button>
      </div>
      <p class="text-sm text-ash">Trocar equipamento, atributos ou habilidades não interrompe a {{ noun }}.</p>

      <AdaptiveDialog
        v-model:open="stopOpen"
        :title="`Parar a ${noun}?`"
        :description="gathering
          ? `O ciclo atual será concluído antes de liberar ${classPresentation[character.classId].name}.`
          : `O servidor liquida o período até agora e libera ${classPresentation[character.classId].name}.`"
      >
        <ul v-if="gathering" class="grid list-disc gap-1.5 pl-5">
          <li>Os ciclos de coleta já concluídos ficam com você, com a experiência de profissão.</li>
          <li>
            A coleta termina ao fim do ciclo atual<template v-if="cycleEndsInMs !== null"> (em {{ formatShortDuration(cycleEndsInMs) }})</template>;
            o ciclo será entregue.
          </li>
          <li>Até lá {{ classPresentation[character.classId].name }} continua ocupado e não pode ser dispensado.</li>
        </ul>
        <ul v-else class="grid list-disc gap-1.5 pl-5">
          <li>As unidades já concluídas ficam com você, com a experiência de profissão.</li>
          <li>A unidade em andamento não gera produto parcial: os insumos e o ouro dela voltam à conta.</li>
          <li>Os insumos e o ouro das unidades ainda não iniciadas também voltam à conta.</li>
          <li>Para alterar a fila é preciso encerrar a atividade e iniciar outra.</li>
        </ul>
        <p v-if="stopFailure" role="alert" class="mt-4 text-ember">{{ stopFailure }}</p>
        <template #footer>
          <button type="button" class="btn btn-secondary pixel-frame" @click="stopOpen = false">Continuar atividade</button>
          <button type="button" class="btn btn-danger pixel-frame" :disabled="stopping" @click="stop">
            {{ stopping ? "Parando…" : `Parar ${noun}` }}
          </button>
        </template>
      </AdaptiveDialog>
    </template>

    <template v-else>
      <h3 id="profession-activity" tabindex="-1" class="text-heading">Última atividade</h3>
      <p class="text-ash">
        {{ gathering ? "Coleta" : "Fabricação" }}<template v-if="info">: {{ activityPlace(current) }}</template>, encerrada em {{ endedAt() }}.
      </p>
      <p v-if="current.endReason" class="font-bold text-bone">{{ activityEndLabels[current.endReason] }}</p>
      <p v-if="crafting" class="text-sm text-ash">
        Unidades concluídas: {{ crafting.completedUnits.toLocaleString("pt-BR") }} de {{ crafting.units.toLocaleString("pt-BR") }}.
      </p>
      <ActivityResultList :result="current.result" />
    </template>
  </section>
</template>

<style scoped>
.bar {
  height: 8px;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.fill {
  height: 100%;
  background-color: var(--color-moss);
  background-image: repeating-linear-gradient(90deg, transparent 0 3px, rgb(0 0 0 / 0.28) 3px 4px);
}
</style>
