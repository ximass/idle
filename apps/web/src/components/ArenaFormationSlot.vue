<script setup lang="ts">
import type { ClassId, CombatPosition, EquipmentAppearance } from "@medieval-rpg/contracts";
import { positionLabels } from "../activity";
import CharacterSprite from "./CharacterSprite.vue";
import PixelIcon from "./PixelIcon.vue";

defineProps<{
  position: CombatPosition;
  controlId: string;
  classId?: ClassId | undefined;
  equipment?: EquipmentAppearance;
}>();

const markers = { front: "I", middle: "II", rear: "III" } as const;
</script>

<template>
  <div class="formation-slot pixel-frame" :class="`slot-${position}`">
    <label class="slot-label" :for="controlId">
      <span aria-hidden="true" class="slot-marker">{{ markers[position] }}</span>
      {{ positionLabels[position] }}
    </label>
    <div class="slot-stage" aria-hidden="true">
      <span class="slot-floor" />
      <CharacterSprite v-if="classId" :class-id="classId" :equipment="equipment ?? []" label="" />
      <PixelIcon v-else name="party" :size="36" class="slot-empty" />
    </div>
    <div class="slot-controls">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.formation-slot {
  --frame-line: var(--color-iron-strong);
  --frame-fill: var(--color-crypt);
  --lane: var(--color-gold);
  display: grid;
  grid-template-columns: 4rem minmax(0, 1fr);
  grid-template-rows: auto 1fr;
  min-width: 0;
  min-height: 6rem;
}

.slot-middle { --lane: #a3a9dd; }
.slot-rear { --lane: #a7bd94; }

.slot-label {
  grid-column: 2;
  display: flex;
  align-items: center;
  gap: .4rem;
  padding: .45rem .55rem .25rem;
  color: var(--color-parchment);
  font-weight: 800;
}

.slot-marker {
  color: var(--lane);
  min-width: 1.25rem;
  text-align: center;
  font-size: .75rem;
  border: 1px solid color-mix(in srgb, var(--lane), transparent 45%);
}

.slot-stage {
  grid-column: 1;
  grid-row: 1 / span 2;
  position: relative;
  min-width: 0;
  overflow: hidden;
  background: radial-gradient(ellipse at 50% 88%, color-mix(in srgb, var(--lane), transparent 72%), transparent 72%);
}

.slot-stage :deep(.sprite) {
  position: absolute;
  bottom: .5rem;
  left: 50%;
  translate: -50% 0;
  scale: .52;
  transform-origin: center bottom;
  filter: drop-shadow(0 3px 3px #090807);
}

.slot-floor {
  position: absolute;
  inset: auto 8% .42rem;
  height: .55rem;
  border: 1px solid var(--lane);
  background: color-mix(in srgb, var(--lane), transparent 80%);
  transform: perspective(1.25rem) rotateX(42deg);
}

.slot-empty { position: absolute; left: 50%; bottom: 1rem; translate: -50% 0; color: var(--color-ash); }
.slot-controls { min-width: 0; padding: 0 .55rem .35rem; }

@media (width >= 45rem) {
  .formation-slot { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto 1fr; }
  .slot-label { grid-column: 1; }
  .slot-stage { grid-row: 2; min-height: 6.25rem; }
  .slot-stage :deep(.sprite) { scale: .73; }
  .slot-floor { inset-inline: 18%; height: .8rem; }
  .slot-controls { padding-inline: .6rem; }
}
</style>
