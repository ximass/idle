<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { BattleFeed, ReplayHandle, Stance } from "../replay/scene";
import type { BattleTimeline, ReplaySpeed } from "../replay/timeline";

const props = defineProps<{ replay: BattleTimeline; speed: ReplaySpeed; playing: boolean; sceneKey?: string; stance?: Stance }>();
const emit = defineEmits<{ progress: [atMs: number]; end: []; ready: [] }>();
const feed = computed<BattleFeed>(() => ({
  timeline: props.replay, key: props.sceneKey ?? "replay", stance: props.stance ?? "combat", live: props.sceneKey !== undefined,
}));
const container = ref<HTMLElement | null>(null);
const renderState = ref<"loading" | "running" | "paused">("loading");
const failed = ref(false);
let handle: ReplayHandle | null = null;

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
      onProgress: (atMs) => emit("progress", atMs),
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
watch(() => props.playing, (playing) => playing ? handle?.play() : handle?.pause());
watch(() => props.speed, (speed) => handle?.setSpeed(speed));
defineExpose({ seek: (atMs: number) => handle?.seek(atMs) });
</script>

<template>
  <div class="stage" :data-render-state="renderState">
    <div ref="container" class="canvas-host" aria-hidden="true" />
    <p v-if="failed" class="p-4 text-ember">Não foi possível iniciar a animação. Use o modo simplificado.</p>
  </div>
</template>

<style scoped>
.stage {
  overflow: hidden;
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}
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
