<script setup lang="ts">
import type { EncounterScene } from "@medieval-rpg/contracts";
import { computed, ref, watch } from "vue";
import { useSimplifiedCombat } from "../composables/simplifiedCombat";
import { useFieldMap } from "../field/registry";
import { dungeonRoomOf, replayMapLocation } from "../field/selection";
import { wavePresence } from "../field/waves";
import { type BattleTimeline, frameAt, type ReplaySpeed, replaySpeeds } from "../replay/timeline";
import { battlefieldOf, battlefieldTextures } from "../replay/sprites";
import FieldStill from "./FieldStill.vue";
import ReplayStage from "./ReplayStage.vue";
import CombatFrame from "./CombatFrame.vue";

/** Controles, cena, resultado e registro de um combate confirmado pelo servidor. */
const props = defineProps<{
  replay: BattleTimeline & Pick<EncounterScene, "waves">;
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

const backdrop = computed(() => battlefieldTextures[battlefieldOf(props.locationId, props.replay.combatants.map(({ monsterId }) => monsterId))]);
const finalFrame = computed(() => frameAt(props.replay, props.replay.durationMs));
// Trechos de ondas, salas do Covil e o chefe solo usam o mapa. Os demais combates ficam no campo fixo.
const { map, pending: mapPending } = useFieldMap(() => replayMapLocation(props.locationId, props.replay.combatants, !!props.replay.waves));
const room = computed(() => props.replay.combatants.filter(({ side }) => side === "player").length > 1
  ? dungeonRoomOf(props.replay.combatants) : undefined);
const presence = computed(() => props.replay.waves ? wavePresence(props.replay.waves) : undefined);
/** No fim de um trecho de ondas, os inimigos caídos viram uma contagem. */
const outcomeRows = computed(() => props.replay.waves
  ? props.replay.combatants.filter(({ id, side }) => side === "player" || !finalFrame.value.combatants.get(id)?.knockedOut)
  : props.replay.combatants);
const fallenCount = computed(() => props.replay.combatants.length - outcomeRows.value.length);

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
  <CombatFrame :backdrop="backdrop">
    <template #default>
      <div v-if="mapPending" class="field-wait" aria-hidden="true" />
      <ReplayStage
        v-else-if="!simplified"
        :key="map?.id ?? 'fixed'"
        ref="stage"
        :replay="replay"
        :name-of="nameOf"
        :speed="speed"
        :playing="playing"
        :location-id="locationId"
        :map="map"
        :presence="presence"
        :room="room"
        @progress="atMs = $event"
        @end="onEnd"
      />
      <FieldStill v-else-if="map" :map="map" :room="room" />
      <div class="replay-info" :class="{ simplified }">
        <div class="replay-header hud-card pixel-frame">
          <slot name="header" />
          <section v-if="simplified || ended" aria-labelledby="replay-result" aria-live="polite" class="mt-2 border-t border-iron pt-2">
            <h3 id="replay-result" class="text-heading">{{ outcomeText }}</h3>
            <ul class="mt-1 grid gap-0.5 text-sm">
              <li v-for="combatant in outcomeRows" :key="combatant.id">
                {{ nameOf(combatant.id) }}: {{ finalFrame.combatants.get(combatant.id)?.hp ?? 0 }} / {{ combatant.maxHp }} de vida
              </li>
              <li v-if="fallenCount">Inimigos derrotados: {{ fallenCount }}</li>
            </ul>
          </section>
        </div>
        <section v-if="simplified" class="drawer-card hud-card pixel-frame" aria-labelledby="replay-log">
          <h3 id="replay-log" class="text-heading">Eventos</h3>
          <ol class="mt-2 divide-y divide-iron border-y border-iron text-sm">
            <li v-for="entry in log" :key="entry.key" class="flex gap-3 py-1.5">
              <span class="w-14 shrink-0 text-ash">{{ entry.time }}</span>
              <span class="min-w-0">{{ entry.text }}</span>
            </li>
          </ol>
        </section>
      </div>
    </template>

    <template #bar>
      <div class="replay-controls">
        <div class="playback-options hud-card pixel-frame">
          <label class="inline-flex min-h-11 cursor-pointer items-center gap-2 font-bold">
            <input v-model="simplified" type="checkbox" class="size-5 accent-[var(--color-gold)]">
            Modo simplificado
          </label>
          <button v-if="!simplified" type="button" class="btn btn-secondary pixel-frame" :disabled="ended" @click="skip">Ir ao resultado</button>
        </div>
        <div v-if="!simplified" class="transport hud-card pixel-frame">
          <div class="progress-line" aria-hidden="true">
            <div class="h-full bg-gold" :style="{ width: `${(atMs / Math.max(1, replay.durationMs)) * 100}%` }" />
          </div>
          <button type="button" class="btn btn-primary pixel-frame" @click="toggle">
            {{ playing ? "Pausar" : ended ? "Repetir" : atMs > 0 ? "Continuar" : "Reproduzir" }}
          </button>
          <div role="radiogroup" aria-label="Velocidade" class="flex gap-1">
            <label v-for="option in replaySpeeds" :key="option" class="speed" :class="{ active: speed === option }">
              <input v-model="speed" class="sr-only" type="radio" name="replay-speed" :value="option">
              {{ option }}x
            </label>
          </div>
        </div>
      </div>
    </template>
  </CombatFrame>
</template>

<style scoped>
.replay-info {
  grid-area: 1 / 1;
  display: grid;
  width: min(100%, 22rem);
  max-height: 100%;
  overflow-y: auto;
  gap: .5rem;
  overscroll-behavior: contain;
}
.replay-info.simplified { width: min(100%, 48rem); justify-self: center; }
@media (width >= 48rem) {
  .replay-info.simplified { grid-template-columns: 1fr 1fr; align-items: start; }
}
.progress-line { position: absolute; inset: 0 0 auto; z-index: 2; height: 4px; background: var(--color-iron); }
.replay-header { width: 100%; padding: 0.625rem 0.875rem; }
.replay-controls {
  display: flex;
  width: 100%;
  justify-content: space-between;
  align-items: end;
  gap: .375rem;
}
.playback-options, .transport {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: .75rem;
  padding: .625rem;
  font-size: .9375rem;
}
.replay-controls .btn { padding-inline: .625rem; }
.drawer-card { padding: .875rem; }
@media (width < 48rem) {
  .replay-controls { display: grid; width: min(100%, 23rem); grid-template-columns: minmax(0, 1fr); }
  .playback-options, .transport { padding: .25rem .5rem; font-size: .875rem; gap: .25rem; }
  .replay-header { padding: .25rem .625rem .5rem; }
  .replay-header :deep(h2) { font-size: 1.125rem; }
}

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
