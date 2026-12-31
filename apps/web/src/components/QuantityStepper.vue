<script setup lang="ts">
import PixelIcon from "./PixelIcon.vue";

/** Quantidade inteira de 0 a `max`, em BigInt: digitável, com passos de 1, de 10 e o máximo. */
const value = defineModel<bigint>({ required: true });
const props = defineProps<{ name: string; max: bigint; disabled?: boolean }>();

function clamp(next: bigint): bigint {
  if (next < 0n) return 0n;
  return next > props.max ? props.max : next;
}

function type(event: Event): void {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  const digits = input.value.replace(/[^0-9]/g, "");
  value.value = clamp(BigInt(digits || "0"));
  // Mostra o valor já limitado; o campo vazio continua vazio enquanto o jogador digita.
  input.value = digits === "" ? "" : value.value.toString();
}

function restore(event: Event): void {
  if (event.target instanceof HTMLInputElement) event.target.value = value.value.toString();
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-1">
    <button type="button" class="stepper" :disabled="props.disabled || value === 0n" :aria-label="`Reservar menos: ${props.name}`"
      @click="value = clamp(value - 1n)">
      <PixelIcon name="minus" />
    </button>
    <input class="quantity" type="text" inputmode="numeric" autocomplete="off" :value="value.toString()"
      :disabled="props.disabled || props.max === 0n" :aria-label="`Reservar ${props.name}`" @input="type" @blur="restore">
    <button type="button" class="stepper" :disabled="props.disabled || value >= props.max" :aria-label="`Reservar mais: ${props.name}`"
      @click="value = clamp(value + 1n)">
      <PixelIcon name="plus" />
    </button>
    <button type="button" class="stepper text-sm font-bold" :disabled="props.disabled || value >= props.max"
      :aria-label="`Somar +10 à reserva: ${props.name}`" @click="value = clamp(value + 10n)">+10</button>
    <button type="button" class="stepper text-sm font-bold" :disabled="props.disabled || value >= props.max"
      :aria-label="`Máx.: reservar o máximo de ${props.name}`" @click="value = props.max">Máx.</button>
  </div>
</template>

<style scoped>
.stepper {
  display: grid;
  min-width: 2.75rem;
  height: 2.75rem;
  padding-inline: 0.25rem;
  place-items: center;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-crypt);
}

.stepper:disabled {
  cursor: not-allowed;
  opacity: 0.4;
}

.quantity {
  width: 3.5rem;
  height: 2.75rem;
  border: 1px solid var(--color-iron-strong);
  background: var(--color-ink);
  color: var(--color-bone);
  font-size: 1.125rem;
  font-weight: 700;
  text-align: center;
}
</style>
