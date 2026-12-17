<script setup lang="ts">
import type { ClassId } from "@medieval-rpg/contracts";
import archer from "../assets/characters/archer-v2.png";
import cleric from "../assets/characters/cleric-v2.png";
import mage from "../assets/characters/mage-v2.png";
import paladin from "../assets/characters/paladin-v2.png";
import rogue from "../assets/characters/rogue-v2.png";
import warrior from "../assets/characters/warrior-v2.png";

defineProps<{ classId: ClassId; pose?: "idle" | "walk" | "attack" | "defend"; animate?: boolean }>();
const atlas: Readonly<Record<ClassId, string>> = { archer, cleric, mage, paladin, rogue, warrior };
</script>

<template>
  <span class="class-art" :data-class-art="classId" :data-pose="pose ?? 'idle'"
    :data-animate="animate && ((pose && pose !== 'idle') || classId === 'paladin') ? '' : undefined"
    :style="{ backgroundImage: `url('${atlas[classId]}')` }" aria-hidden="true" />
</template>

<style scoped>
.class-art {
  --row: 0%;
  display: block;
  flex: none;
  width: var(--class-art-size, 64px);
  aspect-ratio: 1;
  background-position: 0% var(--row);
  background-repeat: no-repeat;
  background-size: 400% 400%;
  image-rendering: pixelated;
}

.class-art[data-pose='walk'] { --row: 33.333333%; }
.class-art[data-pose='attack'] { --row: 66.666667%; }
.class-art[data-pose='defend'] { --row: 100%; }

/* Uma célula por quarto do ciclo, sem interpolar nem sair dos limites do atlas. */
@keyframes class-art-frames {
  0% { background-position-x: 0%; }
  25% { background-position-x: 33.333333%; }
  50% { background-position-x: 66.666667%; }
  75%, 100% { background-position-x: 100%; }
}

@media (prefers-reduced-motion: no-preference) {
  .class-art[data-animate] { animation: class-art-frames 1s step-end 4; }
  .class-art[data-pose='walk'][data-animate] { animation-duration: 600ms; }
  .class-art[data-pose='attack'][data-animate] { animation: class-art-frames 600ms step-end 1; }
  .class-art[data-pose='defend'][data-animate] { animation: class-art-frames 800ms step-end 1; }
}

@media (prefers-reduced-motion: reduce) {
  .class-art[data-pose='walk'], .class-art[data-pose='defend'] { background-position-x: 33.333333%; }
  .class-art[data-pose='attack'] { background-position-x: 66.666667%; }
}
</style>
