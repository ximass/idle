<script setup lang="ts">
import type { Character } from "@medieval-rpg/contracts";
import { computed, onMounted, ref, useId, watch } from "vue";
import { describeError } from "../api/client";
import { combatLimitText, type EncounterCategory as Category, encounterCategories, itemPresentation, locationName, locationPresentation } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { formatDecimal } from "../format";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useSessionStore } from "../stores/session";
import { limitConfig, readRemembered, writeRemembered } from "../restart";
import EncounterCategory from "./EncounterCategory.vue";
import PixelIcon from "./PixelIcon.vue";
import PotionThresholdField from "./PotionThresholdField.vue";

const props = defineProps<{ character: Character; restart: boolean; initialLocationId?: string | undefined }>();
const emit = defineEmits<{ started: [] }>();
const starting = defineModel<boolean>("starting", { default: false });
const activities = useActivitiesStore();
const inventory = useInventoryStore();
const session = useSessionStore();
const intents = createIntentKeys();

const locationId = ref<string | null>(null);
/** Quantidade reservada por item, restrita aos itens que a localidade selecionada aceita. */
const reserved = ref(new Map<string, bigint>());
const threshold = ref<number | "">(50);
const failure = ref<string | null>(null);
const locationFailure = ref<string | null>(null);
const reserveId = useId();
// Última configuração deste herói (local, reservas e limiar), lida uma vez; o servidor revalida tudo ao iniciar.
const remembered = readRemembered(session.account?.id, props.character.id);

function available(itemId: string): bigint {
  return BigInt(inventory.inventory?.stacks.find((stack) => stack.itemId === itemId)?.quantity ?? "0");
}
const categoryOrder = Object.keys(encounterCategories) as Category[];

const options = computed(() => (activities.locations ?? []).filter(({ mode }) => mode === "solo").map((location) => ({
  ...location,
  /** Categorias dos encontros da localidade, na ordem Comum, Elite, Chefe. */
  categories: categoryOrder.filter((category) => location.encounters.some((encounter) => encounter.category === category)),
  bossLimitMs: location.encounters.find((encounter) => encounter.category === "boss")?.maxDurationMs,
  name: locationName(location.id),
  summary: locationPresentation[location.id]?.summary ?? "",
  eligible: props.character.level >= location.minimumLevel,
})));
const selected = computed(() => options.value.find(({ id }) => id === locationId.value) ?? null);
// Limiar padrão da localidade; no local lembrado do herói, o limiar que ele usou da última vez.
watch(() => selected.value?.potionThresholdPercent, (value) => {
  if (value === undefined) return;
  const own = remembered?.locationId === selected.value?.id ? remembered?.potionThresholdPercent ?? null : null;
  threshold.value = own ?? value;
}, { immediate: true });
const reservable = computed(() => (selected.value?.reservableItems ?? []).map((itemId) => ({
  itemId,
  name: itemPresentation(itemId).name,
  available: available(itemId),
  quantity: reserved.value.get(itemId) ?? 0n,
})));

async function loadLocations(): Promise<void> {
  locationFailure.value = null;
  try {
    await activities.loadLocations();
  } catch (error) {
    locationFailure.value = describeError(error);
  }
}

onMounted(loadLocations);

// Escolha explícita do mapa primeiro; depois o último local liberado do herói; por fim o primeiro liberado.
watch(options, (list) => {
  if (locationId.value !== null) return;
  const preferred = list.find(({ id, eligible }) => id === props.initialLocationId && eligible)
    ?? list.find(({ id, eligible }) => id === remembered?.locationId && eligible);
  locationId.value = (preferred ?? list.find(({ eligible }) => eligible) ?? list[0])?.id ?? null;
}, { immediate: true });

// As reservas lembradas valem para o mesmo local, limitadas ao estoque e aos itens aceitos, assim que o inventário chega.
let rememberedApplied = remembered === null;
watch([selected, () => inventory.inventory], () => {
  const location = selected.value;
  if (rememberedApplied || remembered === null || location === null || inventory.inventory === null) return;
  rememberedApplied = true;
  if (remembered.locationId !== location.id || !location.eligible) return;
  const limited = limitConfig(remembered, location, available);
  reserved.value = new Map(limited.reserved.map(({ itemId, quantity }) => [itemId, BigInt(quantity)]));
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
  if (starting.value || activities.isActive(props.character.id) || selected.value === null || !selected.value.eligible) return;
  const reserve = reservable.value.filter(({ quantity }) => quantity > 0n)
    .map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() }));
  const trigger = reserve.length > 0 && selected.value.potionThresholdPercent !== undefined && threshold.value !== ""
    ? threshold.value : undefined;
  const intent = JSON.stringify([props.character.id, selected.value.id, reserve, trigger]);
  starting.value = true;
  failure.value = null;
  try {
    const remember = { locationId: selected.value.id, reserved: reserve, potionThresholdPercent: typeof threshold.value === "number"
      && Number.isInteger(threshold.value) && threshold.value >= 1 && threshold.value <= 100 ? threshold.value : null };
    await activities.start(props.character.id, selected.value.id, reserve, intents.get(intent), trigger);
    intents.settle(intent);
    writeRemembered(session.account?.id, props.character.id, remember);
    reserved.value = new Map();
    emit("started");
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    starting.value = false;
  }
}
</script>

<template>
  <form @submit.prevent="start">
    <p class="mt-1 max-w-[60ch] text-sm text-ash">
      A expedição continua enquanto você estiver conectado e por até 12 horas offline. Ela termina se o personagem morrer.
    </p>
    <div v-if="locationFailure" class="mt-3">
      <p role="alert" class="text-ember">{{ locationFailure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="loadLocations">Tentar de novo</button>
    </div>
    <p v-else-if="activities.locations === null" class="mt-3 text-ash">Carregando localidades…</p>
    <p v-else-if="options.length === 0" class="mt-3 text-ash">Nenhuma localidade disponível.</p>
    <fieldset v-else class="mt-3 grid gap-2" :disabled="starting">
      <legend class="sr-only">Localidade</legend>
      <label
        v-for="option in options"
        :key="option.id"
        class="option pixel-frame flex cursor-pointer items-center gap-3 p-3"
        :class="{ selected: locationId === option.id, blocked: !option.eligible }"
      >
        <input v-model="locationId" class="sr-only" type="radio" :name="`${reserveId}-location`" :value="option.id" :disabled="!option.eligible">
        <span class="grid size-12 shrink-0 place-items-center bg-ink text-moss" aria-hidden="true">
          <PixelIcon name="pelt" />
        </span>
        <span class="min-w-0 flex-1">
          <span class="block font-display text-heading text-parchment">{{ option.name }}</span>
          <span class="block text-sm text-ash">
            {{ option.eligible ? option.summary : `Requer nível ${option.minimumLevel}.` }}
            Solo, nível {{ option.minimumLevel }}+.
          </span>
          <span v-if="option.categories.length" class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span class="sr-only">Encontros:</span>
            <EncounterCategory v-for="category in option.categories" :key="category" :category="category" />
            <span v-if="option.bossLimitMs" class="text-sm text-ash">O combate do chefe dura {{ combatLimitText(option.bossLimitMs) }}.</span>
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
          {{ formatDecimal(entry.available.toString()) }} disponíveis. Se você reservar poções, a expedição termina quando precisar de outra com a reserva vazia. As poções que sobrarem voltam ao inventário.
        </p>
      </div>
      <div class="flex items-center gap-1" role="group" :aria-labelledby="`${reserveId}-${entry.itemId}`">
        <button
          type="button"
          class="stepper"
          :disabled="starting || entry.quantity === 0n"
          :aria-label="`Reservar menos: ${entry.name}`"
          @click="changeReserved(entry.itemId, -1n)"
        >
          <PixelIcon name="minus" />
        </button>
        <output class="min-w-10 text-center text-lg font-bold" aria-live="polite">{{ entry.quantity.toString() }}</output>
        <button
          type="button"
          class="stepper"
          :disabled="starting || entry.quantity >= entry.available"
          :aria-label="`Reservar mais: ${entry.name}`"
          @click="changeReserved(entry.itemId, 1n)"
        >
          <PixelIcon name="plus" />
        </button>
      </div>
    </div>

    <PotionThresholdField
      v-if="selected?.potionThresholdPercent !== undefined && reservable.some(({ available }) => available > 0n)"
      v-model="threshold"
      class="mt-2"
      :disabled="starting"
    />

    <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
    <button
      type="submit"
      class="btn btn-primary pixel-frame mt-4"
      :disabled="starting || activities.isActive(props.character.id) || selected === null || !selected.eligible"
    >
      {{ starting ? "Iniciando…" : props.restart ? "Reiniciar atividade" : "Iniciar atividade" }}
    </button>
  </form>
</template>

<style scoped>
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
