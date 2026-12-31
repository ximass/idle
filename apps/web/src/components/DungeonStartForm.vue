<script setup lang="ts">
import { combatPosition, type Character, type CombatPosition, type Location, type TrioFormation } from "@medieval-rpg/contracts";
import { computed, nextTick, ref, watch } from "vue";
import { positionLabels } from "../activity";
import { describeError } from "../api/client";
import { classPresentation, itemPresentation } from "../content/labels";
import { createIntentKeys } from "../equipment";
import { formatDecimal } from "../format";
import {
  limitConfig, readDungeonSupplies, type RememberedSupplies, type ReservedStack, writeDungeonSupplies,
} from "../restart";
import { useActivitiesStore } from "../stores/activities";
import { useInventoryStore } from "../stores/inventory";
import { useSessionStore } from "../stores/session";
import ClassSigil from "./ClassSigil.vue";
import PixelIcon from "./PixelIcon.vue";
import PotionThresholdField from "./PotionThresholdField.vue";

const props = defineProps<{
  open: boolean;
  section: "formation" | "supplies";
  formId: string;
  location: Location;
  ready: Character[];
  previous?: TrioFormation | undefined;
}>();
const emit = defineEmits<{ started: [activityId: string]; "invalid-supplies": []; "show-supplies": [] }>();
const activities = useActivitiesStore();
const inventory = useInventoryStore();
const session = useSessionStore();
const intents = createIntentKeys();
const draft = ref<TrioFormation>();
/** Só o que o jogador digitou nesta abertura; os demais campos mostram a reserva lembrada, limitada ao estoque. */
const edits = ref<Record<string, string>>({});
const remembered = ref<RememberedSupplies | null>(null);
const threshold = ref<number | "">(50);
/** Relê a última reserva desta dungeon neste navegador. */
function restore(): void {
  remembered.value = readDungeonSupplies(session.account?.id, props.location.id);
  edits.value = {};
  threshold.value = remembered.value?.potionThresholdPercent ?? props.location.potionThresholdPercent ?? 50;
}
restore();
const pending = defineModel<boolean>("pending", { required: true });
const failure = ref("");
const feedback = ref<HTMLElement | null>(null);
const selected = ref<CombatPosition>();
const dropTarget = ref<CombatPosition>();
const list = ref<HTMLElement | null>(null);

const formation = computed(() => {
  const [front, middle, rear] = props.ready;
  if (!front || !middle || !rear) return;
  const preferred = draft.value ?? props.previous;
  return preferred && Object.values(preferred).every((id) => props.ready.some((character) => character.id === id))
    ? preferred
    : { front: front.id, middle: middle.id, rear: rear.id };
});

const rows = computed(() => {
  const members = formation.value;
  if (!members) return [];
  return combatPosition.options.flatMap((position) => {
    const character = props.ready.find(({ id }) => id === members[position]);
    return character ? [{ position, character }] : [];
  });
});

const supplies = computed(() => props.location.reservableItems.map((itemId) => ({
  itemId, name: itemPresentation(itemId).name, icon: itemPresentation(itemId).icon,
  stock: inventory.inventory?.stacks.find((entry) => entry.itemId === itemId)?.quantity ?? "0",
})));

function stockOf(itemId: string): bigint {
  return BigInt(supplies.value.find((entry) => entry.itemId === itemId)?.stock ?? "0");
}

const prefill = computed(() => new Map(limitConfig(remembered.value, props.location, stockOf).reserved
  .map(({ itemId, quantity }) => [itemId, quantity])));

/** Texto atual do campo de cada item. */
function quantityOf(itemId: string): string {
  return edits.value[itemId] ?? prefill.value.get(itemId) ?? "";
}

const totalReserved = computed(() => supplies.value.reduce((total, { itemId }) => {
  const text = quantityOf(itemId).trim();
  return /^[0-9]{1,19}$/.test(text) ? total + BigInt(text) : total;
}, 0n));

function edit(itemId: string, event: Event): void {
  if (!(event.target instanceof HTMLInputElement)) return;
  edits.value = { ...edits.value, [itemId]: event.target.value };
  failure.value = "";
}

let pointer: { id: number; position: CombatPosition; x: number; y: number } | undefined;
let dragged = false;

watch(() => props.open, (open) => {
  if (open) {
    draft.value = undefined;
    restore();
    failure.value = "";
    selected.value = undefined;
  }
});

watch(failure, (message) => {
  if (message && props.open) feedback.value?.scrollIntoView({ block: "nearest" });
}, { flush: "post" });

function swap(from: CombatPosition, to: CombatPosition): void {
  const members = formation.value;
  if (members && from !== to) draft.value = { ...members, [from]: members[to], [to]: members[from] };
  selected.value = undefined;
}

function select(position: CombatPosition, event: MouseEvent): void {
  if (event.detail !== 0 && dragged) return;
  if (selected.value) swap(selected.value, position);
  else selected.value = position;
}

function beginDrag(position: CombatPosition, event: PointerEvent): void {
  if (!event.isPrimary || event.button !== 0 || !(event.currentTarget instanceof HTMLElement)) return;
  pointer = { id: event.pointerId, position, x: event.clientX, y: event.clientY };
  dragged = false;
  event.currentTarget.setPointerCapture(event.pointerId);
}

function positionAt(event: PointerEvent): CombatPosition | undefined {
  const row = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-dungeon-position]");
  if (row && list.value?.contains(row)) {
    return combatPosition.options.find((position) => position === row.dataset.dungeonPosition);
  }
}

function moveDrag(event: PointerEvent): void {
  if (!pointer || pointer.id !== event.pointerId) return;
  if (!dragged && Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y) < 8) return;
  dragged = true;
  selected.value = pointer.position;
  dropTarget.value = positionAt(event);
}

function clearDrag(): void {
  if (dragged) selected.value = undefined;
  pointer = undefined;
  dropTarget.value = undefined;
}

function endDrag(event: PointerEvent): void {
  if (!pointer || pointer.id !== event.pointerId) return;
  const target = dragged ? positionAt(event) : undefined;
  if (target) swap(pointer.position, target);
  clearDrag();
}

function revealInvalidSupply(event: Event): void {
  const field = event.target;
  if (props.section !== "formation" || !(field instanceof HTMLInputElement)) return;
  event.preventDefault();
  emit("invalid-supplies");
  void nextTick(() => {
    field.focus();
    field.reportValidity();
  });
}

async function start(): Promise<void> {
  const members = formation.value;
  if (!members || pending.value) return;
  failure.value = "";
  const reserved: ReservedStack[] = [];
  for (const { itemId, stock } of supplies.value) {
    const quantity = quantityOf(itemId).trim() || "0";
    if (!/^[0-9]{1,19}$/.test(quantity) || BigInt(quantity) > BigInt(stock)) {
      emit("invalid-supplies");
      failure.value = "Informe uma quantidade de poções dentro do estoque disponível.";
      return;
    }
    if (BigInt(quantity) > 0n) reserved.push({ itemId, quantity: BigInt(quantity).toString() });
  }
  const target = props.location.id;
  const trigger = reserved.length > 0 && props.location.potionThresholdPercent !== undefined && threshold.value !== ""
    ? threshold.value : undefined;
  const intent = JSON.stringify([target, members, reserved, trigger]);
  // Campo não editado preserva a quantidade lembrada: falta de estoque não encolhe a preferência.
  const preference = {
    reserved: props.location.reservableItems.flatMap((itemId) => {
      const quantity = edits.value[itemId] === undefined
        ? remembered.value?.reserved.find((entry) => entry.itemId === itemId)?.quantity
        : reserved.find((entry) => entry.itemId === itemId)?.quantity;
      return quantity === undefined ? [] : [{ itemId, quantity }];
    }),
    potionThresholdPercent: typeof threshold.value === "number" && Number.isInteger(threshold.value)
      && threshold.value >= 1 && threshold.value <= 100 ? threshold.value : null,
  };
  pending.value = true;
  try {
    const entered = await activities.startTrio(members, target, reserved, intents.get(intent), trigger);
    intents.settle(intent);
    writeDungeonSupplies(session.account?.id, target, preference);
    emit("started", entered.id);
  } catch (error) {
    failure.value = describeError(error);
  } finally {
    pending.value = false;
  }
}
</script>

<template>
  <form :id="props.formId" class="grid min-w-0 gap-4" @submit.prevent="start" @invalid.capture="revealInvalidSupply">
    <template v-if="formation">
      <div v-show="props.section === 'formation'">
        <h3 class="font-sans text-base font-bold text-ash">Formação do trio</h3>
        <p class="mt-1 text-sm text-ash">Arraste pela alça ou selecione duas posições para trocar. Ataques comuns miram primeiro a linha frontal.</p>
        <button v-if="supplies.length" type="button" class="supply-summary" @click="emit('show-supplies')">
          Poções: {{ totalReserved === 0n ? "nenhuma reservada" : `${formatDecimal(totalReserved.toString())} ${totalReserved === 1n ? "reservada" : "reservadas"}` }}
          <span aria-hidden="true">›</span>
        </button>
        <ol ref="list" class="mt-2 grid gap-1.5" aria-label="Posições do trio">
          <li v-for="{ position, character } in rows" :key="position"
            :data-dungeon-position="position" class="formation-row"
            :class="{ selected: selected === position, target: dropTarget === position && selected !== position }">
            <ClassSigil :class-id="character.classId" size="xs" />
            <div class="min-w-0 wrap-anywhere">
              <span class="block text-sm text-ash">{{ positionLabels[position] }}</span>
              <strong class="block leading-tight text-parchment">{{ classPresentation[character.classId].name }}</strong>
              <span class="text-sm text-ash">Nível {{ character.level }}</span>
            </div>
            <button type="button" class="grip" :disabled="pending"
              :aria-label="`Mover ${classPresentation[character.classId].name}, ${positionLabels[position]}`" :aria-pressed="selected === position"
              @click="select(position, $event)"
              @pointerdown="beginDrag(position, $event)" @pointermove="moveDrag" @pointerup="endDrag"
              @pointercancel="clearDrag" @lostpointercapture="clearDrag">
              <span aria-hidden="true">⠿</span>
            </button>
          </li>
        </ol>
      </div>
      <fieldset v-if="supplies.length" v-show="props.section === 'supplies'" :disabled="pending" class="grid min-w-0 gap-2">
        <legend class="mb-1 font-bold text-ash">Reserva de poções</legend>
        <label v-for="{ itemId, name, icon, stock } in supplies" :key="itemId" class="supply-row">
          <PixelIcon :name="icon" :size="24" class="text-gold" />
          <span class="min-w-0 wrap-anywhere">
            <span class="block font-bold">{{ name }}</span>
            <span class="text-sm text-ash">{{ formatDecimal(stock) }} na conta</span>
          </span>
          <input :value="quantityOf(itemId)" :disabled="stock === '0'" class="quantity"
            type="text" inputmode="numeric" maxlength="19" placeholder="0" :aria-label="`Reservar ${name}`" @input="edit(itemId, $event)">
        </label>
        <PotionThresholdField
          v-if="props.location.potionThresholdPercent !== undefined && supplies.some(({ stock }) => stock !== '0')"
          v-model="threshold"
        />
      </fieldset>
    </template>
    <p v-if="failure" ref="feedback" role="alert" class="text-ember">{{ failure }}</p>
  </form>
</template>

<style scoped>
.formation-row,
.supply-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.5rem;
  padding: 0.375rem 0.5rem;
}

.formation-row {
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.supply-summary {
  min-height: 2.75rem;
  color: var(--color-gold);
  font-size: 0.875rem;
  font-weight: 700;
  text-align: left;
}

.formation-row.selected {
  border-color: var(--color-gold);
}

.formation-row.target {
  border-color: var(--color-gold-bright);
  background: var(--color-iron);
}

.grip {
  display: grid;
  min-width: 2.75rem;
  min-height: 2.75rem;
  place-items: center;
  color: var(--color-gold);
  font-size: 1.5rem;
  cursor: grab;
  touch-action: none;
  user-select: none;
}

.grip:active {
  cursor: grabbing;
}

.quantity {
  width: clamp(4rem, 15vw, 6rem);
  min-height: 2.75rem;
  border: 1px solid var(--color-iron-strong);
  padding-inline: 0.5rem;
  background: var(--color-ink);
  color: var(--color-bone);
}
</style>
