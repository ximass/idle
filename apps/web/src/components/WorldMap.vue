<script setup lang="ts">
import type { Character, Location } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { isDungeon, locationName } from "../content/labels";
import { mapPlaces, mapSize, terrain } from "../content/world-map";
import ClassSigil from "./ClassSigil.vue";
import PixelIcon from "./PixelIcon.vue";

const props = defineProps<{
  locations: readonly Location[];
  /** Personagens em atividade em cada localidade, para mostrar onde a equipe está. */
  present: ReadonlyMap<string, readonly Character[]>;
  headingId: string;
}>();
const emit = defineEmits<{ select: [locationId: string] }>();

// Um caminho por cor reduz o SVG a poucas dezenas de nós.
const layers = computed(() => {
  const byFill = new Map<string, string[]>();
  for (const { x, y, w, h, fill } of terrain) {
    const parts = byFill.get(fill) ?? [];
    parts.push(`M${x} ${y}h${w}v${h}h${-w}z`);
    byFill.set(fill, parts);
  }
  return [...byFill].map(([fill, parts]) => ({ fill, d: parts.join("") }));
});

const markers = computed(() => props.locations.flatMap((location) => {
  const place = mapPlaces[location.id];
  if (place === undefined) return [];
  return [{
    ...place,
    id: location.id,
    name: locationName(location.id),
    detail: `${isDungeon(location.id) ? "Dungeon em trio" : "Expedição solo"}, nível ${location.minimumLevel}+`,
    present: props.present.get(location.id) ?? [],
  }];
}));
</script>

<template>
  <div class="world-map" role="group" :aria-labelledby="props.headingId">
    <svg
      class="terrain pixelated"
      :viewBox="`0 0 ${mapSize.width} ${mapSize.height}`"
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <path v-for="layer in layers" :key="layer.fill" :d="layer.d" :fill="layer.fill" />
    </svg>
    <div class="vignette" aria-hidden="true" />
    <slot />
    <button
      v-for="marker in markers"
      :key="marker.id"
      type="button"
      class="marker"
      :style="{ left: `${marker.x}%`, top: `${marker.y}%` }"
      :aria-label="`${marker.name}: ${marker.detail}${marker.present.length ? `, ${marker.present.length} em atividade` : ''}`"
      aria-haspopup="dialog"
      @click="emit('select', marker.id)"
    >
      <span v-if="marker.present.length" class="present" aria-hidden="true">
        <ClassSigil v-for="character in marker.present" :key="character.id" :class-id="character.classId" size="xs" />
      </span>
      <span class="pin pixel-frame" :class="{ dungeon: isDungeon(marker.id) }" aria-hidden="true">
        <PixelIcon :name="marker.icon" />
      </span>
      <span class="label" aria-hidden="true">
        <span class="name">{{ marker.name }}</span>
        <span class="detail">Nível {{ locations.find(({ id }) => id === marker.id)?.minimumLevel }}+</span>
      </span>
    </button>
  </div>
</template>

<style scoped>
.world-map {
  position: relative;
  isolation: isolate;
  height: var(--map-height, clamp(15rem, 40dvh, 25rem));
  overflow: hidden;
  border-bottom: 2px solid var(--color-gold);
  background: #15271b;
}

.terrain {
  position: absolute;
  inset: 0;
  z-index: -2;
  width: 100%;
  height: 100%;
}

.vignette {
  position: absolute;
  inset: 0;
  z-index: -1;
  background:
    linear-gradient(180deg, rgb(13 16 18 / 0.82), rgb(13 16 18 / 0.1) 34%, transparent 60%, rgb(13 16 18 / 0.35)),
    radial-gradient(ellipse at 50% 55%, transparent 55%, rgb(13 16 18 / 0.55));
  pointer-events: none;
}

.marker {
  position: absolute;
  display: grid;
  width: max-content;
  min-width: 2.75rem;
  justify-items: center;
  gap: 0.25rem;
  transform: translate(-50%, -1.375rem);
  color: var(--color-bone);
  text-align: center;
}

.pin {
  --frame-line: var(--color-gold);
  --frame-fill: var(--color-ink);
  display: grid;
  width: 2.75rem;
  height: 2.75rem;
  place-items: center;
  color: var(--color-moss);
  transition: transform 120ms ease-out;
}

.pin.dungeon {
  --frame-line: var(--color-blood);
  color: var(--color-ember);
}

.marker:hover .pin,
.marker:focus-visible .pin {
  --frame-line: var(--color-gold-bright);
  --frame-width: 2px;
  transform: translateY(-2px);
}

.marker:focus-visible {
  outline: none;
}

.label {
  display: grid;
  max-width: 8.5rem;
  padding: 0.125rem 0.375rem;
  background: rgb(13 16 18 / 0.86);
  line-height: 1.15;
}

.name {
  color: var(--color-parchment);
  font-family: var(--font-display);
  font-size: 1.0625rem;
}

.detail {
  color: var(--color-ash);
  font-size: 0.75rem;
  font-weight: 700;
}

.present {
  position: absolute;
  top: .25rem;
  left: calc(50% + 1.5rem);
  display: flex;
  gap: 0.125rem;
}

.present :deep(.sigil) { width: 1.25rem; height: 1.25rem; }
.present :deep(svg) { width: 1rem; height: 1rem; }

/* O terreno segue o espaço disponível, não a largura da janela. Os marcadores
   mantêm coordenadas, alvos de toque e legenda; no mapa compacto a legenda vai ao lado. */
@media (min-width: 48rem) {
  .world-map { height: clamp(16rem, calc(100dvh - var(--hud-top-h) - var(--dock-h) - 8rem), 36rem); }
}
@media (max-width: 47.99rem), (max-height: 46rem) {
  .marker {
    width: min(45%, 10rem); min-height: 44px; grid-template-columns: 1.75rem minmax(0, 1fr);
    align-items: center; justify-items: stretch; gap: 0; transform: translate(-50%, -50%);
    background: rgb(13 16 18 / .89); border: 1px solid var(--color-iron-strong);
    text-align: left;
  }
  .pin { width: 1.75rem; height: 2rem; }
  .pin :deep(svg) { width: 1.25rem; height: 1.25rem; }
  .label { max-width: none; background: transparent; padding: .12rem .2rem; line-height: 1.03; }
  .name { font-size: .98rem; }
  .detail { font-size: .75rem; }
  .present { bottom: auto; top: 100%; left: .15rem; gap: 0; z-index: 1; }
  .present :deep(.sigil) { width: 1rem; height: 1rem; }
  .present :deep(svg) { width: .8rem; height: .8rem; }
}
@media (prefers-reduced-motion: reduce) {
  .pin { transition: none; }
}
</style>
