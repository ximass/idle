<script setup lang="ts">
import type { ReplayCast } from "@medieval-rpg/contracts";
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import type { BattleFeed, ReplayHandle, Stance } from "../replay/scene";
import { type BattleTimeline, type ReplaySpeed, skillName } from "../replay/timeline";

const props = defineProps<{ replay: BattleTimeline; speed: ReplaySpeed; playing: boolean; nameOf: (id: string) => string; sceneKey?: string; stance?: Stance; locationId?: string | null | undefined }>();
const emit = defineEmits<{ progress: [atMs: number]; end: []; ready: [] }>();
const feed = computed<BattleFeed>(() => ({
  timeline: props.replay, key: props.sceneKey ?? "replay", stance: props.stance ?? "combat", live: props.sceneKey !== undefined,
  locationId: props.locationId,
}));
const container = ref<HTMLElement | null>(null);
const renderState = ref<"loading" | "running" | "paused">("loading");
const failed = ref(false);
const recentSkills = shallowRef<readonly ReplayCast[]>([]);
let handle: ReplayHandle | null = null;
let motionPreference: MediaQueryList | null = null;

const castHistory = computed(() => {
  const entries: { cast: ReplayCast; until: number }[] = [];
  const preparing = new Map<string, { until: number }>();
  for (const cast of props.replay.casts ?? []) {
    const previous = preparing.get(cast.sourceId);
    if (previous) previous.until = cast.atMs;
    preparing.delete(cast.sourceId);
    const entry = { cast, until: cast.stage === "start" ? Infinity : cast.atMs + 1_500 };
    entries.push(entry);
    if (cast.stage === "start") preparing.set(cast.sourceId, entry);
  }
  return entries;
});

function progress(atMs: number): void {
  const latest: ReplayCast[] = [];
  for (const { cast, until } of castHistory.value) {
    if (cast.atMs > atMs) break;
    if (atMs < until) latest.push(cast);
  }
  latest.reverse();
  if (latest.length !== recentSkills.value.length || latest.some((cast, index) => cast !== recentSkills.value[index])) {
    recentSkills.value = latest;
  }
  emit("progress", Math.max(0, atMs));
}

function onVisibility(): void {
  if (!handle) return;
  if (document.hidden) handle.sleep();
  else handle.wake();
  renderState.value = document.hidden ? "paused" : "running";
}

function onMotionPreference(event: MediaQueryListEvent): void {
  handle?.setEnvironmentMotion(!event.matches);
}

onMounted(async () => {
  const element = container.value;
  if (!element) return;
  try {
    const scene = await import("../replay/scene");
    const rig = feed.value.timeline.combatants.some(({ classId }) => classId === "mage") ? await scene.loadMageRig() : null;
    if (element !== container.value) return;
    motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    handle = scene.mountReplay(element, feed.value, {
      onReady: () => {
        handle?.setFeed(feed.value);
        handle?.setSpeed(props.speed);
        onVisibility();
        emit("ready");
        if (props.playing) handle?.play();
      },
      onProgress: progress,
      onEnd: () => emit("end"),
    }, rig, !motionPreference.matches);
    motionPreference.addEventListener("change", onMotionPreference);
    document.addEventListener("visibilitychange", onVisibility);
  } catch {
    failed.value = true;
  }
});

onUnmounted(() => {
  document.removeEventListener("visibilitychange", onVisibility);
  motionPreference?.removeEventListener("change", onMotionPreference);
  handle?.destroy();
  handle = null;
});
watch(feed, (next) => handle?.setFeed(next));
watch(() => props.sceneKey, () => { recentSkills.value = []; });
watch(() => props.playing, (playing) => playing ? handle?.play() : handle?.pause());
watch(() => props.speed, (speed) => handle?.setSpeed(speed));
defineExpose({ seek: (atMs: number) => handle?.seek(atMs) });
</script>

<template>
  <div class="stage" :data-render-state="renderState">
    <div ref="container" class="canvas-host" aria-hidden="true" />
    <ul v-if="recentSkills.length" class="skills" aria-label="Habilidades recentes">
      <li v-for="skill in recentSkills" :key="`${skill.sourceId}:${skill.skillId}:${skill.atMs}:${skill.stage}`">
        <span>{{ nameOf(skill.sourceId) }}</span> · {{ skillName(skill) }}
        <span v-if="skill.stage === 'start'"> · Preparando</span>
        <span v-else-if="skill.stage === 'interrupted'"> · Interrompida</span>
        <span v-else-if="skill.stage === 'fizzle'"> · Falhou</span>
      </li>
    </ul>
    <p v-if="failed" class="render-error hud-card pixel-frame p-4 text-ember">Não foi possível iniciar a animação. Use o modo simplificado.</p>
  </div>
</template>

<style scoped>
.stage {
  grid-area: 1 / 1;
  display: grid;
  align-self: stretch;
  place-content: end center;
  min-width: 0;
  pointer-events: none;
}

/* A formação e os efeitos mantêm a escala do campo 512 × 288. Em retrato,
   limitar o corte das laterais preserva a retaguarda dos dois times. */
.canvas-host {
  position: absolute;
  z-index: -2;
  top: 50%;
  left: 50%;
  width: min(120vw, 100dvh * 16 / 9);
  aspect-ratio: 16 / 9;
  translate: -50% -50%;
  image-rendering: pixelated;
}

/* Prolongar apenas as bordas do cenário nos formatos extremos. */
@media (aspect-ratio < 40/27) {
  .canvas-host { mask-image: linear-gradient(transparent, black 16% 82%, transparent); }
}

@media (aspect-ratio > 16/9) {
  .canvas-host { mask-image: linear-gradient(to right, transparent, black 9% 91%, transparent); }
}

.canvas-host :deep(canvas) {
  display: block;
  width: 100% !important;
  height: 100% !important;
  image-rendering: pixelated;
}

.skills {
  display: flex;
  flex-wrap: wrap;
  gap: .1rem 1rem;
  justify-content: center;
  padding: .25rem .75rem;
  color: var(--color-parchment);
  text-align: center;
  line-height: 1.2;
  font-size: .875rem;
  font-weight: 700;
  background: rgb(21 25 29 / .86);
}
.skills li { min-width: 0; overflow-wrap: anywhere; }
.skills span { color: var(--color-bone); }
@media (width >= 48rem) {
  .stage {
    place-content: start end;
    justify-self: end;
    max-width: min(20rem, 42%);
  }
  .skills { display: grid; justify-items: end; gap: .25rem; background: transparent; padding: 0; }
  .skills li { background: rgb(21 25 29 / .86); padding: .25rem .625rem; }
}
</style>
