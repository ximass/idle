<script setup lang="ts">
import type { ReplayCast } from "@medieval-rpg/contracts";
import { computed, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import type { BattleFeed, ReplayHandle, Stance } from "../replay/scene";
import { type BattleTimeline, type ReplaySpeed, skillName } from "../replay/timeline";

const props = defineProps<{ replay: BattleTimeline; speed: ReplaySpeed; playing: boolean; sceneKey?: string; stance?: Stance }>();
const emit = defineEmits<{ progress: [atMs: number]; end: []; ready: [] }>();
const feed = computed<BattleFeed>(() => ({
  timeline: props.replay, key: props.sceneKey ?? "replay", stance: props.stance ?? "combat", live: props.sceneKey !== undefined,
}));
const container = ref<HTMLElement | null>(null);
const renderState = ref<"loading" | "running" | "paused">("loading");
const failed = ref(false);
const recentSkills = shallowRef<readonly ReplayCast[]>([]);
let handle: ReplayHandle | null = null;

function progress(atMs: number): void {
  const casts = props.replay.casts ?? [];
  const latest: ReplayCast[] = [];
  for (let index = casts.length - 1; index >= 0 && latest.length < 3; index -= 1) {
    const cast = casts[index];
    if (!cast || cast.atMs > atMs) continue;
    if (atMs - cast.atMs >= 1_500) break;
    if (!latest.some(({ sourceId }) => sourceId === cast.sourceId)) latest.push(cast);
  }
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

onMounted(async () => {
  const element = container.value;
  if (!element) return;
  try {
    const scene = await import("../replay/scene");
    const rig = feed.value.timeline.combatants.some(({ classId }) => classId === "mage") ? await scene.loadMageRig() : null;
    if (element !== container.value) return;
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
    }, rig);
    document.addEventListener("visibilitychange", onVisibility);
  } catch {
    failed.value = true;
  }
});

onUnmounted(() => {
  document.removeEventListener("visibilitychange", onVisibility);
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
      <li v-for="skill in recentSkills" :key="skill.sourceId">
        {{ skillName(skill) }}
        <span v-if="skill.stage === 'start'"> · Preparando</span>
        <span v-else-if="skill.stage === 'interrupted'"> · Interrompida</span>
        <span v-else-if="skill.stage === 'fizzle'"> · Falhou</span>
      </li>
    </ul>
    <p v-if="failed" class="p-4 text-ember">Não foi possível iniciar a animação. Use o modo simplificado.</p>
  </div>
</template>

<style scoped>
.stage {
  position: relative;
  overflow: hidden;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}
.skills {
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  column-gap: .75rem;
  margin: 0;
  padding: .18rem .45rem .25rem;
  color: var(--color-parchment);
  text-align: center;
  font-size: .875rem;
  font-weight: 700;
  background: rgb(19 23 21 / 88%);
}
.skills li { min-width: 0; overflow-wrap: anywhere; }
.skills span { color: var(--color-ash); }
.canvas-host {
  width: 100%;
  aspect-ratio: 16 / 9;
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
