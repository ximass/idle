<script setup lang="ts">
import type { ReplayCast } from "@medieval-rpg/contracts";
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import type { BattleFeed, ReplayHandle, Stance } from "../replay/scene";
import { battlefieldOf, battlefieldTextures } from "../replay/sprites";
import { type BattleTimeline, type ReplaySpeed, skillName } from "../replay/timeline";

const props = defineProps<{ replay: BattleTimeline; speed: ReplaySpeed; playing: boolean; nameOf: (id: string) => string; sceneKey?: string; stance?: Stance; locationId?: string | null | undefined }>();
const emit = defineEmits<{ progress: [atMs: number]; end: []; ready: [] }>();
const feed = computed<BattleFeed>(() => ({
  timeline: props.replay, key: props.sceneKey ?? "replay", stance: props.stance ?? "combat", live: props.sceneKey !== undefined,
  locationId: props.locationId,
}));
/** Mesmo cenário do Phaser, já no fundo do contêiner enquanto o canvas carrega. */
const backdrop = computed(() => ({ backgroundImage: `url("${battlefieldTextures[battlefieldOf(props.locationId, props.replay.combatants.map(({ monsterId }) => monsterId))]}")` }));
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
    <div ref="container" class="canvas-host" :style="backdrop" aria-hidden="true" />
    <ul v-if="recentSkills.length" class="skills" aria-label="Habilidades recentes">
      <li v-for="skill in recentSkills" :key="`${skill.sourceId}:${skill.skillId}:${skill.atMs}:${skill.stage}`">
        <span>{{ nameOf(skill.sourceId) }}</span> · {{ skillName(skill) }}
        <span v-if="skill.stage === 'start'"> · Preparando</span>
        <span v-else-if="skill.stage === 'interrupted'"> · Interrompida</span>
        <span v-else-if="skill.stage === 'fizzle'"> · Falhou</span>
      </li>
    </ul>
    <p v-if="failed" class="p-4 text-ember">Não foi possível iniciar a animação. Use o modo simplificado.</p>
  </div>
</template>

<style scoped>
/* A cena preenche a caixa 16:9 do palco (`scene-fit`); o canvas de 512x288 só escala por CSS. */
.stage {
  position: absolute;
  inset: 0;
  overflow: hidden;
  background: var(--color-ink);
}
/* A moldura fica por cima: o canvas ocupa a caixa inteira e mantém a proporção 16:9 exata. */
.stage::after {
  position: absolute;
  z-index: 2;
  inset: 0;
  border: 1px solid var(--color-iron);
  content: "";
  pointer-events: none;
}
.skills {
  position: absolute;
  inset: auto 0 0;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: .1rem 1rem;
  margin: 0;
  padding: .18rem .45rem .25rem;
  color: var(--color-parchment);
  text-align: center;
  font-size: .875rem;
  font-weight: 700;
  background: rgb(21 25 29 / .82);
  pointer-events: none;
}
.skills li { min-width: 0; overflow-wrap: anywhere; }
.skills span { color: var(--color-ash); }
.canvas-host {
  position: absolute;
  inset: 0;
  background: url("../assets/combat/green-fields.png") center / cover;
  image-rendering: pixelated;
}
.canvas-host :deep(canvas) {
  display: block;
  width: 100% !important;
  height: 100% !important;
  image-rendering: pixelated;
}
</style>
