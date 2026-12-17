<script setup lang="ts">
import type { ClassId, EquipmentAppearance, ProfessionId } from "@medieval-rpg/contracts";
import { computed } from "vue";
import { professionGrip } from "../content/character-sprite";
import CharacterSprite from "./CharacterSprite.vue";
import ProfessionHandTool from "./ProfessionHandTool.vue";
import ProfessionWorkProp from "./ProfessionWorkProp.vue";
import ProfessionSupportArm from "./ProfessionSupportArm.vue";

const props = defineProps<{ job: ProfessionId | null; classId: ClassId; equipment: EquipmentAppearance;
  mineral: "copper" | "iron" | "silver"; working: boolean }>();
const twoHanded = computed(() => props.job === "mining" || props.job === "woodcutting");

type Gesture = { readonly duration: number; readonly ready: number; readonly lift: number; readonly hit: number;
  readonly settle: number; readonly tip: readonly [number, number]; readonly color: string; readonly reach?: number };

/** Ângulos do braço, não do sprite todo. O último ponto de cada ferramenta orienta o efeito de contato. */
const gestures: Readonly<Record<ProfessionId, Gesture>> = {
  mining: { duration: 2250, ready: -12, lift: -105, hit: 12, settle: 22, tip: [28, 5], color: "#a99e86" },
  woodcutting: { duration: 2050, ready: -11, lift: -113, hit: 11, settle: 24, tip: [24, 1], color: "#bd9862" },
  herbalism: { duration: 2400, ready: -5, lift: -24, hit: 16, settle: 11, tip: [24, -3], color: "#aabd74", reach: 2 },
  blacksmithing: { duration: 1650, ready: -14, lift: -91, hit: 14, settle: 24, tip: [26, -6], color: "#ffbb5e" },
  carpentry: { duration: 1250, ready: 5, lift: -7, hit: 8, settle: 4, tip: [18, 5], color: "#cead76", reach: 6 },
  tailoring: { duration: 2100, ready: -8, lift: -22, hit: 12, settle: 21, tip: [21, -4], color: "#ebc1b6", reach: 3 },
  jewelcrafting: { duration: 1870, ready: -6, lift: -31, hit: 12, settle: 16, tip: [26, 2], color: "#bee4d2" },
  alchemy: { duration: 2750, ready: -13, lift: -32, hit: 21, settle: 23, tip: [20, -3], color: "#a3c47c", reach: 3 },
};

const pose = computed(() => {
  const { hand, shoulder, support } = professionGrip(props.classId);
  const gripX = hand[0] * 2, gripY = hand[1] * 2;
  const shoulderX = shoulder[0] * 2, shoulderY = shoulder[1] * 2;
  const armLeft = shoulderX - 1, armTop = Math.min(shoulderY, gripY) - 4, armBottom = Math.max(shoulderY, gripY) + 6;
  const g = props.job ? gestures[props.job] : null;
  const dx = gripX + (g?.tip[0] ?? 0) * 2 - shoulderX;
  const dy = gripY + (g?.tip[1] ?? 0) * 2 - shoulderY;
  const radians = (g?.hit ?? 0) * Math.PI / 180;
  const impactX = shoulderX + dx * Math.cos(radians) - dy * Math.sin(radians) + (g?.reach ?? 0);
  const impactY = shoulderY + dx * Math.sin(radians) + dy * Math.cos(radians);
  return {
    "--grip-x": `${gripX}px`, "--grip-y": `${gripY}px`,
    "--support-x": `${support[0] * 2}px`, "--support-y": `${support[1] * 2}px`,
    "--arm-left": `${armLeft}px`, "--arm-top": `${armTop}px`, "--arm-bottom": `${armBottom}px`,
    "--shoulder-x": `${shoulderX}px`, "--shoulder-y": `${shoulderY}px`,
    "--ready": `${g?.ready ?? 0}deg`, "--lift": `${g?.lift ?? 0}deg`,
    "--hit": `${g?.hit ?? 0}deg`, "--settle": `${g?.settle ?? 0}deg`,
    "--reach": `${g?.reach ?? 0}px`, "--cycle": `${g?.duration ?? 2200}ms`,
    "--impact-x": `${Math.round(impactX)}px`,
    "--impact-y": `${Math.round(22 + impactY)}px`,
    "--chip": g?.color ?? "#c5b085",
  };
});
</script>

<template>
  <div class="rig" :class="{ working: working && job, equipped: job, 'two-handed': twoHanded }" :data-gesture="job ?? undefined"
    :style="pose" aria-hidden="true">
    <div class="ground-shadow hero-shadow" />
    <div class="ground-shadow prop-shadow" />
    <div class="actor">
      <div class="body"><CharacterSprite :class-id="classId" :equipment="equipment" label="" /></div>
      <ProfessionSupportArm v-if="twoHanded" :class-id="classId" />
      <div v-if="job" class="working-arm">
        <div class="tool"><ProfessionHandTool :job="job" /></div>
        <div class="arm-pixels"><CharacterSprite :class-id="classId" :equipment="equipment" label="" /></div>
        <svg v-if="twoHanded" class="support-hand" data-grip="support" :data-class="classId"
          viewBox="0 0 12 12" width="12" height="12" shape-rendering="crispEdges">
          <path fill="#362923" d="M2 3h2V1h5v1h2v7H9v2H3V9H1V5h1z"/>
          <path class="palm" d="M3 4h2V2h4v2h1v4H8v2H4V8H2V5h1z"/>
          <path class="knuckles" d="M5 3h4v2H8v2H6V6H4V5h1z"/>
        </svg>
      </div>
    </div>
    <div class="prop"><ProfessionWorkProp :job="job" :mineral="mineral" /></div>
    <div v-if="job" class="impact">
      <i v-for="chip in 4" :key="chip" :style="{ '--i': chip }" />
    </div>
  </div>
</template>

<style>
@property --profession-grip-angle {
  syntax: "<angle>";
  inherits: true;
  initial-value: 0deg;
}
</style>

<style scoped>
.rig {
  position: absolute;
  left: 50%;
  bottom: .6rem;
  width: 268px;
  height: 150px;
  translate: -50% 0;
  transform-origin: bottom center;
  scale: .84;
  pointer-events: none;
}
.actor { position: absolute; inset: 22px auto auto 0; width: 160px; height: 128px; transform-origin: 79px 123px; }
.body, .working-arm, .arm-pixels { position: absolute; inset: 0; }
/* Complementary masks share this diagonal seam. The extra pixel of overlap covers the moving shoulder. */
.equipped .body { clip-path: polygon(0 0, 100% 0, 100% var(--arm-top), var(--arm-left) var(--arm-top),
  var(--arm-left) var(--arm-bottom), 100% var(--arm-bottom), 100% 100%, 0 100%); }
.two-handed .actor {
  --profession-grip-angle: var(--ready);
  --support-back: 12px;
  --support-down: 8px;
}
.two-handed .working-arm { rotate: var(--profession-grip-angle); }
.support-hand {
  position: absolute;
  left: calc(var(--grip-x) - var(--support-back) - 6px);
  top: calc(var(--grip-y) + var(--support-down) - 6px);
  --palm: #a37457;
  --knuckles: #d5a27b;
}
.support-hand[data-class="paladin"] { --palm: #777e99; --knuckles: #b3b9d0; }
.support-hand[data-class="rogue"] { --palm: #56352e; --knuckles: #825137; }
.palm { fill: var(--palm); }
.knuckles { fill: var(--knuckles); }
.arm-pixels { clip-path: polygon(var(--arm-left) var(--arm-top), 100% var(--arm-top),
  100% var(--arm-bottom), var(--arm-left) var(--arm-bottom)); }
.working-arm { transform-origin: var(--shoulder-x) var(--shoulder-y); rotate: var(--ready); }
.tool { position: absolute; left: calc(var(--grip-x) - 16px); top: calc(var(--grip-y) - 30px); }
.tool svg { display: block; }
.prop { position: absolute; z-index: 1; width: 133px; left: 129px; bottom: 0; filter: drop-shadow(0 2px 1px #171612b8); }
.prop svg { display: block; width: 100%; }
.rig[data-gesture="mining"] .prop { left: 123px; bottom: -1px; }
.rig[data-gesture="woodcutting"] .prop { left: 126px; bottom: 1px; }
.rig[data-gesture="herbalism"] .prop { left: 139px; width: 116px; bottom: 0; }
.ground-shadow { position: absolute; bottom: -3px; height: 14px; background: radial-gradient(ellipse, #12130fe5, #17150e00 70%); }
.hero-shadow { left: 29px; width: 91px; }
.prop-shadow { left: 136px; width: 118px; }
.impact { position: absolute; z-index: 2; top: var(--impact-y); left: var(--impact-x); }
.impact i {
  position: absolute; inset: 0 auto auto 0; width: 3px; height: 2px;
  rotate: calc(var(--i) * 19deg); background: var(--chip); opacity: 0;
}
[data-gesture="blacksmithing"] .impact i { box-shadow: 0 0 4px #eb742c; }
[data-gesture="alchemy"] .impact i, [data-gesture="jewelcrafting"] .impact i { border-radius: 50%; width: 2px; }
@container (width >= 30rem) { .rig { scale: 1; bottom: .9rem; } }
@container (width >= 43rem) { .rig { scale: 1.28; bottom: 1.05rem; } }
@media (prefers-reduced-motion: no-preference) {
  .working .working-arm { animation: gesture var(--cycle) infinite; }
  .working[data-gesture="carpentry"] .working-arm { animation-name: sawing; }
  .working[data-gesture="alchemy"] .working-arm { animation-name: pouring; }
  .working .actor { animation: shift-weight var(--cycle) infinite; }
  .working.two-handed .actor { animation: shift-weight var(--cycle) infinite, grip-gesture var(--cycle) infinite; }
  .working.two-handed .working-arm { animation: none; }
  .working .impact i { animation: chip var(--cycle) infinite; }
  @keyframes gesture {
    0%, 100% { rotate: var(--ready); translate: 0; }
    28% { rotate: var(--lift); translate: 0; animation-timing-function: cubic-bezier(.65, .05, .77, .43); }
    47% { rotate: var(--hit); translate: var(--reach) 0; animation-timing-function: ease-out; }
    56% { rotate: var(--settle); translate: var(--reach) 0; }
    76% { rotate: var(--ready); translate: 0; }
  }
  @keyframes shift-weight {
    0%, 85%, 100% { transform: none; }
    28% { transform: rotate(-3deg); }
    47%, 56% { transform: rotate(2deg); }
  }
  @keyframes grip-gesture {
    0%, 100% { --profession-grip-angle: var(--ready); }
    28% { --profession-grip-angle: var(--lift); animation-timing-function: cubic-bezier(.65, .05, .77, .43); }
    47% { --profession-grip-angle: var(--hit); animation-timing-function: ease-out; }
    56% { --profession-grip-angle: var(--settle); }
    76% { --profession-grip-angle: var(--ready); }
  }
  @keyframes sawing {
    0%, 100% { rotate: var(--ready); translate: 0; }
    28% { rotate: var(--lift); translate: -3px 0; }
    47% { rotate: var(--hit); translate: var(--reach) 0; }
    60% { rotate: var(--hit); translate: -4px 0; }
    75% { rotate: var(--hit); translate: 7px 0; }
    87% { rotate: var(--settle); translate: -2px 0; }
  }
  @keyframes pouring {
    0%, 100% { rotate: var(--ready); translate: 0; }
    28% { rotate: var(--lift); translate: 0; }
    47% { rotate: var(--hit); translate: var(--reach) 0; }
    68% { rotate: var(--settle); translate: var(--reach) 0; }
    85% { rotate: var(--ready); translate: 0; }
  }
  @keyframes chip {
    0%, 46%, 100% { opacity: 0; transform: none; }
    47% { opacity: .9; transform: none; }
    58% { opacity: .65; transform: translate(calc(4px + var(--i) * 3px), calc(-3px - var(--i) * 3px)); }
    68% { opacity: 0; transform: translate(calc(7px + var(--i) * 4px), 6px); }
  }
}
</style>
