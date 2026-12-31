<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import type { FieldMap } from "../field/field-map";

/**
 * O mesmo lugar do modo animado, parado e sem Phaser: o chão e os objetos do mapa desenhados uma vez num canvas,
 * em volta de uma clareira do percurso (na dungeon, a da sala atual).
 */
const props = defineProps<{ map: FieldMap; room?: number | undefined }>();
/** Onde a primeira clareira do percurso não mostraria o lugar: na Clareira, o carvalho é o centro. */
const landmarks: Readonly<Record<string, { x: number; y: number } | undefined>> = { "hollow-oak-clearing": { x: 768, y: 470 } };
const host = ref<HTMLElement | null>(null);
const canvas = ref<HTMLCanvasElement | null>(null);
const drawn = ref(false);
let sources: Promise<readonly [HTMLImageElement, HTMLImageElement]> | undefined;
let observer: ResizeObserver | null = null;
let alive = true;

function load(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = url;
  });
}

/** Canto da vista num eixo: centrada no ponto sem sair do mapa; se a vista for maior que ele, o mapa fica ao centro. */
const corner = (centre: number, view: number, size: number) =>
  Math.round(view >= size ? (size - view) / 2 : Math.max(0, Math.min(size - view, centre - view / 2)));

async function draw(): Promise<void> {
  const map = props.map;
  sources ??= Promise.all([load(map.ground), load(map.props)]);
  const [ground, atlas] = await sources;
  const element = canvas.value, box = host.value;
  if (!alive || !element || !box || map !== props.map || !box.clientWidth || !box.clientHeight) return;
  // A mesma ampliação inicial da câmera em telas maiores.
  const scale = window.innerWidth >= 600 && window.innerHeight >= 500 ? 2 : 1;
  element.width = Math.ceil(box.clientWidth / scale);
  element.height = Math.ceil(box.clientHeight / scale);
  element.style.width = `${element.width * scale}px`;
  element.style.height = `${element.height * scale}px`;
  const context = element.getContext("2d");
  if (!context) return;
  const centre = landmarks[map.id] ?? map.route[props.room ?? 0] ?? map.route[0] ?? { x: map.width / 2, y: map.height / 2 };
  const left = corner(centre.x, element.width, map.width), top = corner(centre.y, element.height, map.height);
  context.imageSmoothingEnabled = false;
  context.fillStyle = "#0a090b";
  context.fillRect(0, 0, element.width, element.height);
  context.drawImage(ground, -left, -top);
  for (const { frame, x, y } of [...map.placements].sort((a, b) => a.y - b.y)) {
    const source = map.propFrames[frame];
    if (!source) continue;
    context.drawImage(atlas, source.x, source.y, source.width, source.height,
      Math.round(x - source.width / 2) - left, y - source.height - top, source.width, source.height);
  }
  drawn.value = true;
}

const redraw = () => void draw().catch(() => { sources = undefined; });

onMounted(() => {
  observer = new ResizeObserver(redraw);
  if (host.value) observer.observe(host.value);
});
onUnmounted(() => {
  alive = false;
  observer?.disconnect();
});
watch(() => props.map, () => { sources = undefined; drawn.value = false; redraw(); });
watch(() => props.room, redraw);
</script>

<template>
  <div ref="host" class="field-still" aria-hidden="true" :data-field-still="map.id" :data-still-room="room" :data-drawn="drawn">
    <canvas ref="canvas" />
  </div>
</template>

<style scoped>
/* Atrás do HUD, no lugar do cenário pintado da moldura e sob o seu escurecimento. */
.field-still {
  position: absolute;
  z-index: -2;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
}
.field-still canvas { display: block; image-rendering: pixelated; }
</style>
