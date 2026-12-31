/** Liga o mapa à tela: tamanho do canvas, zoom lembrado, área livre do HUD e comandos da câmera. */
import { onUnmounted, ref, type Ref } from "vue";
import { clampZoom, defaultZoom, minimumZoom, viewport, type Zoom } from "./camera";
import type { FieldMap } from "./field-map";
import type { CameraState, FieldView } from "./field-world";
import { attachFieldGestures } from "./gestures";

const zoomKey = "medieval-rpg.field-zoom";
/** Uma linha da legenda de habilidades, que em retrato estreito aparece sobre os comandos da câmera. */
const captionReservePx = 32;

export interface FieldHandle {
  setView(view: FieldView): void;
  pan(dx: number, dy: number): void;
  recenter(): void;
}

function storedZoom(): number | null {
  try {
    const saved = Number(localStorage.getItem(zoomKey));
    return saved >= 1 && saved <= 3 ? saved : null;
  } catch { return null; }
}

export function useFieldView(map: FieldMap, host: Ref<HTMLElement | null>, stage: Ref<HTMLElement | null>, handle: () => FieldHandle | null) {
  let preferred = storedZoom();
  const zoom = ref<Zoom>(1);
  const minimum = ref<Zoom>(1);
  const following = ref(true);
  let cssPerWorld = 1;
  let current: FieldView = { width: 320, height: 320, offset: { x: 0, y: 0 }, margin: { top: 0, bottom: 0 }, aside: 0 };
  /** Maior altura já vista da legenda de habilidades em telas estreitas: a câmera não pula quando ela some. */
  let caption = captionReservePx;
  let cleanup: (() => void) | undefined;

  /** Cartões que cobrem o alto do palco: o do combate ao vivo ou o do replay. */
  const card = () => stage.value?.parentElement?.querySelector(".battle-hud, .replay-info");

  /**
   * Comandos da câmera: em linha, junto à base (retrato estreito), eles e a legenda de habilidades encurtam a área
   * livre; em coluna, ocupam a lateral direita.
   */
  function controls(frame: DOMRect, area: DOMRect | undefined) {
    const rect = stage.value?.querySelector(".stage-controls")?.getBoundingClientRect();
    if (!rect?.width || !area) return { bottom: null, aside: 0 };
    if (rect.width <= rect.height) return { bottom: null, aside: Math.max(0, frame.right - rect.left) };
    caption = Math.max(caption, stage.value?.querySelector(".skills")?.getBoundingClientRect().height ?? 0);
    return { bottom: rect.top - frame.top - caption, aside: 0 };
  }

  /** Área entre o cartão do combate e a barra de comandos, em pixels CSS da moldura. */
  function freeArea(element: HTMLElement) {
    const frame = element.getBoundingClientRect();
    const area = stage.value?.getBoundingClientRect();
    const cover = card()?.getBoundingClientRect();
    let top = area ? area.top - frame.top : 0;
    const commands = controls(frame, area);
    const bottom = commands.bottom ?? (area ? area.bottom - frame.top : frame.height);
    const middle = frame.left + frame.width / 2;
    if (cover && cover.left < middle && cover.right > middle) top = Math.max(top, cover.bottom - frame.top);
    const open = bottom > top;
    return { x: frame.width / 2, y: open ? (top + bottom) / 2 : frame.height / 2,
      top: open ? top : 0, bottom: open ? frame.height - bottom : 0, aside: commands.aside };
  }

  function measure(): FieldView {
    const element = host.value;
    if (!element?.clientWidth || !element.clientHeight) return current;
    const css = { width: element.clientWidth, height: element.clientHeight };
    const dpr = window.devicePixelRatio || 1;
    minimum.value = minimumZoom(css, dpr, map);
    zoom.value = clampZoom(preferred ?? defaultZoom(css), minimum.value);
    const view = viewport(css, dpr, zoom.value);
    cssPerWorld = view.cssPerWorld;
    element.style.setProperty("--field-width", `${view.cssWidth}px`);
    element.style.setProperty("--field-height", `${view.cssHeight}px`);
    element.dataset.zoom = String(zoom.value);
    element.dataset.view = `${view.width},${view.height}`;
    element.dataset.scale = String(cssPerWorld);
    const at = freeArea(element);
    current = { width: view.width, height: view.height,
      offset: { x: Math.round(at.x / cssPerWorld - view.width / 2), y: Math.round(at.y / cssPerWorld - view.height / 2) },
      margin: { top: Math.round(Math.max(0, at.top) / cssPerWorld), bottom: Math.round(Math.max(0, at.bottom) / cssPerWorld) },
      aside: Math.ceil(at.aside / cssPerWorld) };
    return current;
  }

  function update(): void {
    handle()?.setView(measure());
  }

  function setZoom(next: number): void {
    const value = clampZoom(next, minimum.value);
    if (value === zoom.value) return;
    preferred = value;
    try { localStorage.setItem(zoomKey, String(value)); } catch { /* Preferência só desta visita. */ }
    update();
  }

  function recenter(): void {
    handle()?.recenter();
  }

  /** Estado publicado pela cena a cada quadro; vai direto ao DOM, sem reatividade por quadro. */
  function onCamera({ following: follows, scroll, hero }: CameraState): void {
    following.value = follows;
    const element = host.value;
    if (!element) return;
    element.dataset.following = String(follows);
    element.dataset.camera = `${scroll.x},${scroll.y}`;
    element.dataset.hero = `${Math.round(hero.x * cssPerWorld)},${Math.round(hero.y * cssPerWorld)}`;
  }

  function onActors(state: string): void {
    if (host.value) host.value.dataset.actors = state;
  }

  function attach(): FieldView {
    const element = host.value;
    if (!element) return current;
    const observer = new ResizeObserver(update);
    for (const target of [element, stage.value, card()]) {
      if (target) observer.observe(target);
    }
    // A densidade muda ao mover a janela entre telas ou ao ampliar a página.
    window.addEventListener("resize", update);
    const detach = attachFieldGestures(element, {
      pan: (dx, dy) => handle()?.pan(dx / cssPerWorld, dy / cssPerWorld),
      zoom: step => setZoom(zoom.value + step),
    });
    cleanup = () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      detach();
    };
    return measure();
  }

  onUnmounted(() => cleanup?.());

  return { zoom, minimum, following, attach, update, setZoom, recenter, onCamera, onActors };
}
