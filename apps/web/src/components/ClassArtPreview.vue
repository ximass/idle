<script setup lang="ts">
import type { ClassId } from "@medieval-rpg/contracts";
import { ref } from "vue";
import { classPresentation, playableClasses } from "../content/labels";
import AdaptiveDialog from "./AdaptiveDialog.vue";
import ClassArtSprite from "./ClassArtSprite.vue";

const poses = [
  { id: "idle", label: "Repouso" },
  { id: "walk", label: "Caminhada" },
  { id: "attack", label: "Ataque" },
  { id: "defend", label: "Defesa" },
] as const;
type Pose = (typeof poses)[number]["id"];

const open = ref(false);
const classId = ref<ClassId>("paladin");
const pose = ref<Pose>("idle");
const playback = ref(0);

function selectPose(next: Pose): void {
  pose.value = next;
  playback.value++;
}

function show(): void {
  classId.value = "paladin";
  selectPose("idle");
  open.value = true;
}

function selectClass(next: ClassId): void {
  classId.value = next;
  selectPose(pose.value);
}
</script>

<template>
  <button type="button" class="btn btn-secondary pixel-frame" @click="show">Prévia das classes</button>
  <AdaptiveDialog v-model:open="open" title="Prévia das classes"
    description="Compare o elenco. Estas artes não alteram o equipamento nem o combate.">
    <div v-if="open" class="grid gap-3">
      <div class="lineup" role="group" aria-label="Classes">
        <button v-for="entry in playableClasses" :key="entry" type="button" class="class-choice"
          :aria-pressed="classId === entry" @click="selectClass(entry)">
          <ClassArtSprite :class-id="entry" />
          {{ classPresentation[entry].name }}
        </button>
      </div>
      <div class="art-stage" :aria-label="`Visual de ${classPresentation[classId].name}`" role="img" data-testid="class-art-stage">
        <ClassArtSprite :key="playback" :class-id="classId" :pose="pose" animate />
      </div>
      <div class="pose-controls" role="group" :aria-label="`Animações de ${classPresentation[classId].name}`">
        <button v-for="entry in poses" :key="entry.id" type="button"
          class="btn btn-secondary pixel-frame" :aria-pressed="pose === entry.id" @click="selectPose(entry.id)">
          {{ entry.label }}
        </button>
      </div>
    </div>
  </AdaptiveDialog>
</template>

<style scoped>
.art-stage {
  --class-art-size: 128px;
  position: relative;
  display: grid;
  min-height: 8.5rem;
  place-items: center;
  isolation: isolate;
  border: 1px solid var(--color-iron);
  background: radial-gradient(ellipse at 50% 72%, #2c3944, #171d21 70%);
}

.art-stage::before {
  position: absolute;
  z-index: -1;
  left: 50%;
  bottom: 12%;
  width: 6rem;
  height: 0.8rem;
  translate: -50%;
  border-radius: 50%;
  background: #0d1319;
  content: "";
}

.pose-controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.5rem; }
.pose-controls [aria-pressed='true'] { --frame-line: var(--color-gold); color: var(--color-gold); }
.lineup { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.3rem; }
.class-choice {
  display: grid;
  justify-items: center;
  min-width: 0;
  padding: 0 0.2rem 0.2rem;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
  color: var(--color-ash);
  font-size: 0.78rem;
  font-weight: 700;
}
.class-choice[aria-pressed='true'], .class-choice:hover { border-color: var(--color-gold); color: var(--color-gold); }
@media (width >= 48rem) { .lineup { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
@media (height < 44rem) {
  .lineup { --class-art-size: 48px; }
  .art-stage { --class-art-size: 96px; min-height: 6.5rem; }
}
</style>
