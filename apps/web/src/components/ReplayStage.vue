<script setup lang="ts">
import type { EncounterReplay } from "@medieval-rpg/contracts";
import { onMounted, onUnmounted, ref, watch } from "vue";
import type { ReplayHandle } from "../replay/scene";
import type { ReplaySpeed } from "../replay/timeline";

/**
 * Canvas do Phaser, carregado sob demanda. A renderização dorme com a aba oculta (D-228) e é
 * destruída ao sair da tela; o andamento do servidor não depende dela.
 */
const props = defineProps<{ replay: EncounterReplay; speed: ReplaySpeed; playing: boolean }>();
const emit = defineEmits<{ progress: [atMs: number]; end: []; ready: [] }>();

const container = ref<HTMLElement | null>(null);
const renderState = ref<"loading" | "running" | "paused">("loading");
const failed = ref(false);
let handle: ReplayHandle | null = null;
let observer: ResizeObserver | null = null;
let stageWidth = 256;

function zoomFor(width: number): number {
  return Math.max(1, Math.floor(width / stageWidth));
}

function onVisibility(): void {
  if (handle === null) return;
  if (document.hidden) {
    handle.sleep();
    renderState.value = "paused";
  } else {
    handle.wake();
    renderState.value = "running";
  }
}

onMounted(async () => {
  const element = container.value;
  if (element === null) return;
  try {
    const scene = await import("../replay/scene");
    stageWidth = scene.stageWidth;
    handle = scene.mountReplay(element, props.replay, zoomFor(element.clientWidth), {
      onReady: () => {
        handle?.setSpeed(props.speed);
        renderState.value = document.hidden ? "paused" : "running";
        if (document.hidden) handle?.sleep();
        emit("ready");
        if (props.playing) handle?.play();
      },
      onProgress: (atMs) => emit("progress", atMs),
      onEnd: () => emit("end"),
    });
    observer = new ResizeObserver(([entry]) => {
      if (entry !== undefined) handle?.setZoom(zoomFor(entry.contentRect.width));
    });
    observer.observe(element);
    document.addEventListener("visibilitychange", onVisibility);
  } catch {
    failed.value = true;
  }
});

onUnmounted(() => {
  document.removeEventListener("visibilitychange", onVisibility);
  observer?.disconnect();
  handle?.destroy();
  handle = null;
});

watch(() => props.playing, (playing) => (playing ? handle?.play() : handle?.pause()));
watch(() => props.speed, (speed) => handle?.setSpeed(speed));

defineExpose({
  seek: (atMs: number) => handle?.seek(atMs),
});
</script>

<template>
  <div class="stage" :data-render-state="renderState">
    <div ref="container" class="canvas-host" aria-hidden="true" />
    <p v-if="failed" class="p-4 text-ember">Não foi possível iniciar a animação. Use o modo simplificado.</p>
  </div>
</template>

<style scoped>
.stage {
  border: 1px solid var(--color-iron);
  background: var(--color-ink);
}

.canvas-host {
  display: flex;
  min-height: 144px;
  justify-content: center;
  overflow: hidden;
}

.canvas-host :deep(canvas) {
  image-rendering: pixelated;
}
</style>
