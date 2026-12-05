<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useSimplifiedCombat } from "../composables/simplifiedCombat";
import { type BattleTimeline, frameAt, type ReplaySpeed, replaySpeeds } from "../replay/timeline";
import ReplayStage from "./ReplayStage.vue";

/** Controles, cena, resultado e registro de um combate confirmado pelo servidor. */
const props = defineProps<{
  replay: BattleTimeline;
  outcomeText: string;
  nameOf: (id: string) => string;
  /** Localidade do combate, para o cenário; ausente na arena, que mantém o campo padrão. */
  locationId?: string | null | undefined;
}>();

const simplified = useSimplifiedCombat();
const playing = ref(false);
const speed = ref<ReplaySpeed>(1);
const atMs = ref(0);
const ended = ref(false);
const stage = ref<InstanceType<typeof ReplayStage> | null>(null);

watch(simplified, () => {
  playing.value = false;
});

const finalFrame = computed(() => frameAt(props.replay, props.replay.durationMs));

const log = computed(() => props.replay.events.map((event, index) => {
  const time = `${(event.atMs / 1000).toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} s`;
  let text: string;
  if (event.kind === "knockout") text = `${props.nameOf(event.combatantId)} caiu.`;
  else if (event.kind === "heal") text = `${props.nameOf(event.sourceId)} curou ${event.amount} de vida.`;
  else if (!event.hit) text = `${props.nameOf(event.sourceId)} errou o ataque.`;
  else text = `${props.nameOf(event.sourceId)} causou ${event.damage} de dano${event.critical ? " crítico" : ""}${event.blocked ? ", com bloqueio" : ""}.`;
  if (event.kind === "attack" && event.absorbedDamage) {
    text += ` A barreira de ${props.nameOf(event.targetId)} absorveu ${event.absorbedDamage} de dano.`;
  }
  return { key: index, time, text };
}));

function toggle(): void {
  if (ended.value) {
    ended.value = false;
    atMs.value = 0;
  }
  playing.value = !playing.value;
}

function skip(): void {
  playing.value = false;
  stage.value?.seek(props.replay.durationMs);
  atMs.value = props.replay.durationMs;
  ended.value = true;
}

function onEnd(): void {
  playing.value = false;
  ended.value = true;
}
</script>

<template>
  <div class="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
    <label class="inline-flex min-h-11 cursor-pointer items-center gap-2 font-bold">
      <input v-model="simplified" type="checkbox" class="size-5 accent-[var(--color-gold)]">
      Modo simplificado
    </label>
    <template v-if="!simplified">
      <button type="button" class="btn btn-primary pixel-frame" @click="toggle">
        {{ playing ? "Pausar" : ended ? "Repetir" : atMs > 0 ? "Continuar" : "Reproduzir" }}
      </button>
      <div role="radiogroup" aria-label="Velocidade" class="flex gap-1">
        <label v-for="option in replaySpeeds" :key="option" class="speed" :class="{ active: speed === option }">
          <input v-model="speed" class="sr-only" type="radio" name="replay-speed" :value="option">
          {{ option }}x
        </label>
      </div>
      <button type="button" class="btn btn-secondary pixel-frame" :disabled="ended" @click="skip">Ir ao resultado</button>
    </template>
  </div>

  <div v-if="!simplified" class="mt-4">
    <ReplayStage
      ref="stage"
      :replay="replay"
      :name-of="nameOf"
      :speed="speed"
      :playing="playing"
      :location-id="locationId"
      @progress="atMs = $event"
      @end="onEnd"
    />
    <div class="mt-1 h-1 bg-iron" aria-hidden="true">
      <div class="h-full bg-gold" :style="{ width: `${(atMs / Math.max(1, replay.durationMs)) * 100}%` }" />
    </div>
  </div>

  <section v-if="simplified || ended" class="mt-5" aria-labelledby="replay-result" aria-live="polite">
    <h3 id="replay-result" class="text-heading">{{ outcomeText }}</h3>
    <ul class="mt-2 grid gap-1 text-sm">
      <li v-for="combatant in replay.combatants" :key="combatant.id">
        {{ nameOf(combatant.id) }}: {{ finalFrame.combatants.get(combatant.id)?.hp ?? 0 }} / {{ combatant.maxHp }} de vida
      </li>
    </ul>
  </section>

  <section v-if="simplified" class="mt-5" aria-labelledby="replay-log">
    <h3 id="replay-log" class="text-heading">Eventos</h3>
    <ol class="mt-2 divide-y divide-iron border-y border-iron text-sm">
      <li v-for="entry in log" :key="entry.key" class="flex gap-3 py-1.5">
        <span class="w-14 shrink-0 text-ash">{{ entry.time }}</span>
        <span class="min-w-0">{{ entry.text }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.speed {
  display: inline-grid;
  min-width: 2.75rem;
  min-height: 2.75rem;
  place-items: center;
  border: 1px solid var(--color-iron-strong);
  color: var(--color-ash);
  font-weight: 700;
  cursor: pointer;
}

.speed.active {
  border-color: var(--color-gold);
  background: var(--color-slate);
  color: var(--color-parchment);
}

.speed:has(:focus-visible) {
  outline: 2px solid var(--color-gold-bright);
  outline-offset: 2px;
}
</style>
