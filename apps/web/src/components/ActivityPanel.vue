<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { computed, nextTick, onMounted, ref, useId, watch } from "vue";
import { activityProgress } from "../activity";
import { describeError } from "../api/client";
import { useNow } from "../composables/now";
import { itemPresentation, locationName, locationPresentation } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { formatDecimal, formatDuration } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import ActivityResultList from "./ActivityResultList.vue";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import LiveCombat from "./LiveCombat.vue";
import PixelIcon from "./PixelIcon.vue";

const props = defineProps<{ character: Character }>();
const activities = useActivitiesStore();
const inventory = useInventoryStore();
const now = useNow(15_000);
const intents = createIntentKeys();

const current = computed(() => activities.byCharacter.get(props.character.id) ?? null);
const progress = computed(() => (current.value === null ? null : activityProgress(current.value, now.value)));
const running = computed(() => progress.value !== null && progress.value.phase !== "finished");

const locationId = ref<string | null>(null);
/** Quantidade reservada por item, restrita aos itens que a localidade selecionada aceita. */
const reserved = ref(new Map<string, bigint>());
const starting = ref(false);
const failure = ref<string | null>(null);
const reserveId = useId();
const battlefield = ref<HTMLElement | null>(null);

function available(itemId: string): bigint {
  return BigInt(inventory.inventory?.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
}
const options = computed(() => (activities.locations ?? []).map((location) => ({
  ...location,
  name: locationName(location.id),
  summary: locationPresentation[location.id]?.summary ?? "",
  eligible: props.character.level >= location.minimumLevel,
})));
const selected = computed(() => options.value.find(({ id }) => id === locationId.value) ?? null);
const reservable = computed(() => (selected.value?.reservableItems ?? []).map((itemId) => ({
  itemId,
  name: itemPresentation(itemId).name,
  available: available(itemId),
  quantity: reserved.value.get(itemId) ?? 0n,
})));

onMounted(async () => {
  try {
    await activities.loadLocations();
  } catch (error) {
    failure.value = describeError(error);
  }
});

watch(options, (list) => {
  if (locationId.value === null) locationId.value = (list.find(({ eligible }) => eligible) ?? list[0])?.id ?? null;
}, { immediate: true });

// Outra localidade aceita outros itens; o estoque também pode diminuir após uma sincronização.
watch([locationId, reservable], () => {
  const next = new Map<string, bigint>();
  for (const { itemId, available: stock, quantity } of reservable.value) {
    if (stock <= 0n || quantity <= 0n) continue;
    // Math.min não aceita bigint.
    if (quantity > stock) next.set(itemId, stock);
    else next.set(itemId, quantity);
  }
  if (next.size !== reserved.value.size || [...next].some(([id, quantity]) => reserved.value.get(id) !== quantity)) {
    reserved.value = next;
  }
});

function changeReserved(itemId: string, delta: 1n | -1n): void {
  const entry = reservable.value.find((candidate) => candidate.itemId === itemId);
  if (entry === undefined) return;
  const next = entry.quantity + delta;
  if (next < 0n || next > entry.available) return;
  const updated = new Map(reserved.value);
  if (next === 0n) updated.delete(itemId);
  else updated.set(itemId, next);
  reserved.value = updated;
}

async function start(): Promise<void> {
  if (selected.value === null || !selected.value.eligible) return;
  const reserve = reservable.value.filter(({ quantity }) => quantity > 0n)
    .map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() }));
  const intent = `${props.character.id}:${selected.value.id}:${reserve.map(({ itemId, quantity }) => `${itemId}=${quantity}`).join(",")}`;
  starting.value = true;
  failure.value = null;
  try {
    await activities.start(props.character.id, selected.value.id, reserve, intents.get(intent));
    intents.settle(intent);
    reserved.value = new Map();
    await nextTick();
    const bounds = battlefield.value?.getBoundingClientRect();
    if (bounds && (bounds.top < 0 || bounds.top > window.innerHeight / 2)) {
      battlefield.value?.scrollIntoView({ block: "start" });
    }
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    starting.value = false;
  }
}

const stopOpen = ref(false);
const stopping = ref(false);
const stopFailure = ref<string | null>(null);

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

async function refreshFinished(): Promise<void> {
  try {
    await activities.sync();
  } catch (error) {
    failure.value = describeError(error);
  }
}

function clock(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit" });
}
</script>

<template>
  <div class="grid gap-6">
    <section v-if="current && progress && running" ref="battlefield" aria-labelledby="activity-current">
      <div class="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 id="activity-current" class="text-heading">{{ locationName(current.locationId) }}</h3>
        <p v-if="progress.phase === 'running'" class="text-ash">termina em {{ formatDuration(progress.remainingMs) }}</p>
        <p v-else class="text-ash">Período concluído. Sincronize para receber o restante.</p>
      </div>
      <LiveCombat v-if="progress.phase === 'running' && current.stopMs === null" :key="current.id"
        :activity-id="current.id" :character="character" @finished="refreshFinished" />
      <div
        class="track mt-2"
        role="progressbar"
        aria-label="Andamento da atividade"
        :aria-valuenow="Math.round(progress.ratio * 100)"
        aria-valuemin="0"
        aria-valuemax="100"
      >
        <div class="fill" :style="{ width: `${progress.ratio * 100}%` }" />
      </div>
      <p class="mt-1 text-sm text-ash">Iniciada em {{ clock(current.startedAt) }}. Limite em {{ clock(current.expiresAt) }}.</p>

      <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
      <h4 class="mt-5 font-bold text-ash">Resultado confirmado até agora</h4>
      <div class="mt-2">
        <ActivityResultList :result="current.result" />
      </div>

      <div class="mt-5 flex flex-wrap gap-3">
        <RouterLink
          :to="{ name: 'replay', params: { id: props.character.id, activityId: current.id } }"
          class="btn btn-secondary pixel-frame"
        >
          Ver último combate
        </RouterLink>
        <button type="button" class="btn btn-secondary pixel-frame" :disabled="activities.syncing" @click="activities.sync()">
          {{ activities.syncing ? "Sincronizando…" : "Sincronizar" }}
        </button>
        <button type="button" class="btn btn-danger pixel-frame" @click="stopOpen = true">Parar atividade</button>
      </div>
      <p class="mt-3 text-sm text-ash">Trocar equipamento ou aplicar pontos também encerra a atividade.</p>
    </section>

    <template v-else>
      <section v-if="current" aria-labelledby="activity-last">
        <h3 id="activity-last" class="text-heading">Última atividade</h3>
        <p class="mt-1 text-ash">{{ locationName(current.locationId) }}, encerrada em {{ clock(current.finishedAt ?? current.expiresAt) }}.</p>
        <div class="mt-3">
          <ActivityResultList :result="current.result" />
        </div>
        <RouterLink
          :to="{ name: 'replay', params: { id: props.character.id, activityId: current.id } }"
          class="mt-3 inline-block text-sm font-bold text-gold underline underline-offset-4"
        >
          Ver último combate
        </RouterLink>
      </section>

      <section aria-labelledby="activity-start">
        <h3 id="activity-start" class="text-heading">{{ current ? "Reiniciar atividade" : "Iniciar atividade" }}</h3>
        <p class="mt-1 max-w-[60ch] text-sm text-ash">
          A atividade dura até 12 horas e continua com a página fechada. Ao terminar, reinicie manualmente.
        </p>
        <p v-if="activities.locations === null && !failure" class="mt-3 text-ash">Carregando localidades…</p>
        <fieldset v-else class="mt-3">
          <legend class="sr-only">Localidade</legend>
          <label
            v-for="option in options"
            :key="option.id"
            class="option pixel-frame flex cursor-pointer items-center gap-3 p-3"
            :class="{ selected: locationId === option.id, blocked: !option.eligible }"
          >
            <input v-model="locationId" class="sr-only" type="radio" name="location" :value="option.id" :disabled="!option.eligible">
            <span class="grid size-12 shrink-0 place-items-center bg-ink text-moss" aria-hidden="true">
              <PixelIcon name="pelt" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block font-display text-heading text-parchment">{{ option.name }}</span>
              <span class="block text-sm text-ash">
                {{ option.eligible ? option.summary : `Requer nível ${option.minimumLevel}.` }}
                Solo, nível {{ option.minimumLevel }}+.
              </span>
            </span>
          </label>
        </fieldset>

        <p v-if="selected && reservable.length === 0" class="mt-4 text-sm text-ash">
          Esta localidade não aceita itens reservados.
        </p>
        <div v-for="entry in reservable" :key="entry.itemId" class="mt-4 flex flex-wrap items-center gap-3">
          <div class="min-w-0 flex-[1_1_12rem]">
            <p :id="`${reserveId}-${entry.itemId}`" class="font-bold">{{ entry.name }} reservada</p>
            <p class="text-sm text-ash">
              Itens não usados voltam ao inventário. {{ formatDecimal(entry.available.toString()) }} disponíveis.
            </p>
          </div>
          <div class="flex items-center gap-1" role="group" :aria-labelledby="`${reserveId}-${entry.itemId}`">
            <button
              type="button"
              class="stepper"
              :disabled="entry.quantity === 0n"
              :aria-label="`Reservar menos: ${entry.name}`"
              @click="changeReserved(entry.itemId, -1n)"
            >
              <PixelIcon name="minus" />
            </button>
            <output class="min-w-10 text-center text-lg font-bold" aria-live="polite">{{ entry.quantity.toString() }}</output>
            <button
              type="button"
              class="stepper"
              :disabled="entry.quantity >= entry.available"
              :aria-label="`Reservar mais: ${entry.name}`"
              @click="changeReserved(entry.itemId, 1n)"
            >
              <PixelIcon name="plus" />
            </button>
          </div>
        </div>

        <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
        <button
          type="button"
          class="btn btn-primary pixel-frame mt-4"
          :disabled="starting || selected === null || !selected.eligible"
          @click="start"
        >
          {{ starting ? "Iniciando…" : current ? "Reiniciar atividade" : "Iniciar atividade" }}
        </button>
      </section>
    </template>

    <AdaptiveDialog
      v-model:open="stopOpen"
      title="Parar a atividade?"
      description="O servidor liquida o período até agora e libera o personagem."
    >
      <ul class="grid list-disc gap-1.5 pl-5">
        <li>Recompensas de encontros concluídos ficam com você.</li>
        <li>Um encontro em andamento é encerrado sem recompensa.</li>
        <li>Poções reservadas e não usadas voltam ao inventário.</li>
      </ul>
      <p v-if="stopFailure" role="alert" class="mt-4 text-ember">{{ stopFailure }}</p>
      <template #footer>
        <button type="button" class="btn btn-secondary pixel-frame" @click="stopOpen = false">Continuar atividade</button>
        <button type="button" class="btn btn-danger pixel-frame" :disabled="stopping" @click="stop">
          {{ stopping ? "Parando…" : "Parar atividade" }}
        </button>
      </template>
    </AdaptiveDialog>
  </div>
</template>

<style scoped>
.track {
  height: 10px;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.fill {
  height: 100%;
  background-color: var(--color-gold);
  background-image: repeating-linear-gradient(90deg, transparent 0 3px, rgb(0 0 0 / 0.25) 3px 4px);
}

.option {
  --frame-fill: var(--color-slate);
}

.option.selected {
  --frame-line: var(--color-gold);
  --frame-width: 2px;
}

.option.blocked {
  cursor: not-allowed;
  opacity: 0.6;
}

.stepper {
  display: grid;
  width: 2.75rem;
  height: 2.75rem;
  place-items: center;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-crypt);
}

.stepper:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}
</style>
