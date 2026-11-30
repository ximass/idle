<script setup lang="ts">
import { combatPosition, type CombatPosition, type TrioFormation } from "@medieval-rpg/contracts";
import { computed, ref, useId, watch } from "vue";
import { positionLabels } from "../activity";
import { describeError } from "../api/client";
import AdaptiveDialog from "../components/AdaptiveDialog.vue";
import { itemPresentation, locationName } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useRosterStore } from "../stores/roster";

const props = defineProps<{ previous?: TrioFormation | undefined }>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ started: [] }>();
const activities = useActivitiesStore();
const roster = useRosterStore();
const inventory = useInventoryStore();
const intents = createIntentKeys();
const formation = ref<TrioFormation>({ front: "", middle: "", rear: "" });
const locationId = ref("");
const quantities = ref<Record<string, string>>({});
const pending = ref(false);
const failure = ref("");
const formId = useId();

const available = computed(() => (roster.characters ?? []).filter(({ id }) => !activities.isActive(id)));
const locations = computed(() => (activities.locations ?? []).filter(({ mode }) => mode === "trio"));
const location = computed(() => locations.value.find(({ id }) => id === locationId.value));
const supplies = computed(() => (location.value?.reservableItems ?? []).map((itemId) => ({
  itemId, name: itemPresentation(itemId).name,
  stock: inventory.inventory?.stacks.find((entry) => entry.itemId === itemId)?.quantity ?? "0",
})));
const eligible = computed(() => {
  const { value } = location;
  return value !== undefined && new Set(Object.values(formation.value)).size === 3
    && Object.values(formation.value).every((id) => available.value.some((character) =>
      character.id === id && character.level >= value.minimumLevel));
});

async function prepare(): Promise<void> {
  failure.value = "";
  const [front, middle, rear] = available.value;
  const previous = props.previous;
  formation.value = previous && Object.values(previous).every((id) => available.value.some((character) => character.id === id))
    ? { ...previous }
    : { front: front?.id ?? "", middle: middle?.id ?? "", rear: rear?.id ?? "" };
  quantities.value = {};
  try {
    await activities.loadLocations();
    locationId.value = locations.value[0]?.id ?? "";
  } catch (error) {
    failure.value = describeError(error);
  }
}

watch(open, (isOpen) => { if (isOpen) void prepare(); });

function changePosition(position: CombatPosition, event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLSelectElement)) return;
  const current = formation.value[position];
  const occupied = combatPosition.options.find((slot) => formation.value[slot] === target.value);
  if (occupied !== undefined) formation.value[occupied] = current;
  formation.value[position] = target.value;
}

async function start(): Promise<void> {
  if (!eligible.value || pending.value) return;
  failure.value = "";
  const reserved = [];
  for (const { itemId, stock } of supplies.value) {
    const value = quantities.value[itemId]?.trim() || "0";
    if (!/^[0-9]{1,19}$/.test(value) || BigInt(value) > BigInt(stock)) {
      failure.value = "Informe uma quantidade de poções dentro do estoque disponível.";
      return;
    }
    if (BigInt(value) > 0n) reserved.push({ itemId, quantity: BigInt(value).toString() });
  }
  const target = locationId.value;
  const members = { ...formation.value };
  const intent = JSON.stringify([target, members, reserved]);
  pending.value = true;
  try {
    await activities.startTrio(members, target, reserved, intents.get(intent));
    intents.settle(intent);
    open.value = false;
    emit("started");
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <AdaptiveDialog
    v-model:open="open"
    title="Dungeon em trio"
    description="Escolha quem ocupa cada posição. Ataques comuns miram primeiro a linha frontal."
  >
    <p v-if="available.length < 3" class="text-ash">Você precisa de três personagens livres para iniciar.</p>
    <form v-else :id="formId" class="grid gap-4" @submit.prevent="start">
      <fieldset :disabled="pending" class="grid min-w-0 gap-2">
        <legend class="sr-only">Posições do trio</legend>
        <label v-for="position in combatPosition.options" :key="position" class="formation-row">
          <span class="font-bold text-parchment">{{ positionLabels[position] }}</span>
          <select :value="formation[position]" class="formation-select" @change="changePosition(position, $event)">
            <option v-for="character in available" :key="character.id" :value="character.id">
              {{ character.name }}
            </option>
          </select>
        </label>
      </fieldset>
      <label v-if="locations.length > 1" class="grid min-w-0 gap-1">
        <span class="font-bold">Dungeon</span>
        <select v-model="locationId" class="formation-select" :disabled="pending">
          <option v-for="option in locations" :key="option.id" :value="option.id">{{ locationName(option.id) }}</option>
        </select>
      </label>
      <p v-if="location" class="text-sm text-ash">
        {{ locationName(location.id) }}, nível {{ location.minimumLevel }}+ para cada integrante.
        <template v-if="location.dungeon">Cada run tem {{ location.dungeon.stages }} etapas e termina no chefe.</template>
        Concede ouro e itens, sem experiência. Dura até 12 horas e termina após três runs fracassadas seguidas.
      </p>
      <p v-else-if="!failure" class="text-sm text-ash" role="status">
        {{ activities.locations === null ? "Carregando dungeon…" : "Nenhuma dungeon disponível." }}
      </p>
      <label v-for="{ itemId, name, stock } in supplies" :key="itemId" class="formation-row">
        <span>
          <span class="block font-bold">{{ name }}</span>
          <span class="text-sm text-ash">{{ stock }} disponíveis na conta</span>
        </span>
        <input v-model="quantities[itemId]" :disabled="pending || stock === '0'" class="formation-select"
          type="text" inputmode="numeric" maxlength="19" placeholder="0" :aria-label="`Reservar ${name}`">
      </label>
    </form>
    <p v-if="failure" role="alert" class="mt-3 text-ember">{{ failure }}</p>
    <button v-if="failure && activities.locations === null" type="button" class="btn btn-secondary pixel-frame mt-2" @click="prepare">
      Tentar de novo
    </button>
    <template #footer>
      <button type="button" class="btn btn-secondary pixel-frame" :disabled="pending" @click="open = false">Cancelar</button>
      <button type="submit" :form="formId" class="btn btn-primary pixel-frame" :disabled="pending || !eligible">
        {{ pending ? "Iniciando…" : "Entrar na dungeon" }}
      </button>
    </template>
  </AdaptiveDialog>
</template>

<style scoped>
.formation-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  align-items: center;
  gap: .5rem;
  border-bottom: 1px solid var(--color-iron);
  padding-block: .375rem;
}

.formation-select {
  width: 100%;
  min-width: 0;
  min-height: 2.75rem;
  border: 1px solid var(--color-iron-strong);
  padding-inline: .5rem;
  background: var(--color-ink);
  color: var(--color-bone);
}
</style>
