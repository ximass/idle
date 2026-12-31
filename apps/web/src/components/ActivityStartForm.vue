<script setup lang="ts">
import type { ActivityPace, Character } from "@medieval-rpg/contracts";
import { computed, onMounted, ref, useId, watch } from "vue";
import { describeError } from "../api/client";
import { combatLimitText, type EncounterCategory as Category, encounterCategories, itemPresentation, locationName } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { formatDecimal } from "../format";
import { paceOptions, resolvePace } from "../pace";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useSessionStore } from "../stores/session";
import { limitConfig, readRemembered, suggestedPotions, suggestedReserve, suggestsReserve, writeRemembered } from "../restart";
import EncounterCategory from "./EncounterCategory.vue";
import PaceSelector from "./PaceSelector.vue";
import PotionThresholdField from "./PotionThresholdField.vue";
import QuantityStepper from "./QuantityStepper.vue";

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
// Sem escolha guardada, o formulário sugere levar poções até o jogador mexer na quantidade (D-348).
const suggests = suggestsReserve(remembered);
const touched = ref(false);
// Ritmo preferido do herói; a troca por Normal, quando o local não o permite, não apaga a preferência.
const preferredPace = ref<ActivityPace | undefined>(remembered?.pace);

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
  eligible: props.character.level >= location.minimumLevel,
})));
const selected = computed(() => options.value.find(({ id }) => id === locationId.value) ?? null);
const paces = computed(() => selected.value ? paceOptions(selected.value, props.character.level) : []);
const pace = computed(() => selected.value?.eligible
  ? resolvePace(selected.value, props.character.level, preferredPace.value) : { pace: undefined, note: null });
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
let rememberedApplied = suggests;
watch([selected, () => inventory.inventory], () => {
  const location = selected.value;
  if (rememberedApplied || remembered === null || location === null || inventory.inventory === null) return;
  rememberedApplied = true;
  if (remembered.locationId !== location.id || !location.eligible) return;
  const limited = limitConfig(remembered, location, available);
  reserved.value = new Map(limited.reserved.map(({ itemId, quantity }) => [itemId, BigInt(quantity)]));
}, { immediate: true });

// A sugestão acompanha o local e o estoque enquanto o jogador não escolher.
watch([selected, () => inventory.inventory], () => {
  const location = selected.value;
  if (!suggests || touched.value || location === null || !location.eligible) return;
  reserved.value = new Map(suggestedReserve(location, available).map(({ itemId, quantity }) => [itemId, BigInt(quantity)]));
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

/** Teto do contrato de início (`startActivityRequest`): inteiro de 64 bits. */
const maxReservedQuantity = 9_223_372_036_854_775_807n;

function setReserved(itemId: string, quantity: bigint): void {
  touched.value = true;
  const updated = new Map(reserved.value);
  if (quantity <= 0n) updated.delete(itemId);
  else updated.set(itemId, quantity);
  reserved.value = updated;
}

async function start(): Promise<void> {
  if (starting.value || activities.isActive(props.character.id) || selected.value === null || !selected.value.eligible) return;
  const reserve = reservable.value.filter(({ quantity }) => quantity > 0n)
    .map(({ itemId, quantity }) => ({ itemId, quantity: quantity.toString() }));
  const trigger = reserve.length > 0 && selected.value.potionThresholdPercent !== undefined && threshold.value !== ""
    ? threshold.value : undefined;
  const sentPace = pace.value.pace;
  const intent = JSON.stringify([props.character.id, selected.value.id, reserve, trigger, sentPace]);
  starting.value = true;
  failure.value = null;
  try {
    const remember = { locationId: selected.value.id, reserved: reserve, potionThresholdPercent: typeof threshold.value === "number"
      && Number.isInteger(threshold.value) && threshold.value >= 1 && threshold.value <= 100 ? threshold.value : null,
      ...(suggests && !touched.value ? { suggestReserve: true as const } : {}),
      ...(preferredPace.value ? { pace: preferredPace.value } : {}) };
    await activities.start(props.character.id, selected.value.id, reserve, intents.get(intent), trigger, sentPace);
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
    <p class="max-w-[60ch] text-sm text-ash">
      Até 12 h offline. Termina se o herói morrer.
    </p>
    <div v-if="locationFailure" class="mt-3">
      <p role="alert" class="text-ember">{{ locationFailure }}</p>
      <button type="button" class="btn btn-secondary pixel-frame mt-2" @click="loadLocations">Tentar de novo</button>
    </div>
    <p v-else-if="activities.locations === null" class="mt-3 text-ash">Carregando localidades…</p>
    <p v-else-if="options.length === 0" class="mt-3 text-ash">Nenhuma localidade disponível.</p>
    <div v-else class="mt-1 grid gap-1">
      <label :for="reserveId + '-destination'" class="font-bold text-ash">Destino</label>
      <select :id="reserveId + '-destination'" v-model="locationId" class="field" :disabled="starting">
        <option v-for="option in options" :key="option.id" :value="option.id" :disabled="!option.eligible">
          {{ option.name }} · nível {{ option.minimumLevel }}+{{ option.eligible ? "" : " · bloqueado" }}
        </option>
      </select>
      <div v-if="selected" class="flex flex-wrap items-center gap-x-2 text-sm text-ash">
        <EncounterCategory v-for="category in selected.categories" :key="category" :category="category" />
        <span v-if="selected.bossLimitMs">O combate do chefe dura {{ combatLimitText(selected.bossLimitMs) }}.</span>
      </div>
    </div>

    <PaceSelector
      v-if="paces.length"
      class="mt-1"
      :options="paces"
      :model-value="pace.pace ?? 'normal'"
      :disabled="starting"
      @update:model-value="preferredPace = $event"
    />
    <p v-if="pace.note" role="status" class="mt-2 text-sm text-gold">{{ pace.note }}</p>

    <p v-if="selected && reservable.length === 0" class="mt-4 text-sm text-ash">
      Esta localidade não aceita itens reservados.
    </p>
    <div v-for="entry in reservable" :key="entry.itemId" class="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
      <div class="min-w-0 flex-[1_1_12rem]">
        <p :id="`${reserveId}-${entry.itemId}`" class="font-bold">{{ entry.name }} reservada</p>
        <p class="text-sm text-ash">
          {{ formatDecimal(entry.available.toString()) }} disponíveis. Se faltar poção, a expedição termina; as sobras voltam.
        </p>
        <p v-if="suggests && entry.available > 0n" class="text-sm text-ash">
          Sugestão: até {{ suggestedPotions }} poções. Pode zerar.
        </p>
      </div>
      <QuantityStepper
        role="group"
        :aria-labelledby="`${reserveId}-${entry.itemId}`"
        :name="entry.name"
        :model-value="entry.quantity"
        :max="entry.available < maxReservedQuantity ? entry.available : maxReservedQuantity"
        :disabled="starting"
        @update:model-value="setReserved(entry.itemId, $event)"
      />
    </div>

    <PotionThresholdField
      v-if="selected?.potionThresholdPercent !== undefined && reservable.some(({ available }) => available > 0n)"
      v-model="threshold"
      class="mt-1"
      :disabled="starting"
    />

    <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
    <button
      type="submit"
      class="btn btn-primary pixel-frame mt-1"
      :disabled="starting || activities.isActive(props.character.id) || selected === null || !selected.eligible"
    >
      {{ starting ? "Iniciando…" : props.restart ? "Reiniciar atividade" : "Iniciar atividade" }}
    </button>
  </form>
</template>
