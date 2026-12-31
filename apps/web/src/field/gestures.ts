/** Arraste, pinça e roda do mouse sobre o mapa. Só eventos de ponteiro; a câmera decide o que fazer com eles. */
export interface GestureHandlers {
  /** Deslocamento do ponteiro em pixels CSS. */
  readonly pan: (dx: number, dy: number) => void;
  readonly zoom: (step: 1 | -1) => void;
}

const dragThresholdPx = 5;
const pinchStep = 1.3;
const wheelStep = 60;
const wheelPauseMs = 180;

export function attachFieldGestures(element: HTMLElement, { pan, zoom }: GestureHandlers): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let origin: { x: number; y: number } | null = null;
  let dragging = false;
  let spread = 0;
  let wheel = 0;
  let wheelAt = 0;
  const gap = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const down = (event: PointerEvent) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    element.setPointerCapture?.(event.pointerId);
    origin = pointers.size === 1 ? { x: event.clientX, y: event.clientY } : null;
    dragging = false;
    spread = gap();
  };
  const move = (event: PointerEvent) => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, next);
    if (pointers.size === 2) {
      const current = gap();
      if (!spread) spread = current;
      else if (current >= spread * pinchStep) { zoom(1); spread = current; }
      else if (current <= spread / pinchStep) { zoom(-1); spread = current; }
      return;
    }
    if (pointers.size !== 1) return;
    // Um toque parado não solta a câmera.
    if (!dragging && origin && Math.hypot(next.x - origin.x, next.y - origin.y) < dragThresholdPx) return;
    const from = !dragging && origin ? origin : previous;
    dragging = true;
    pan(next.x - from.x, next.y - from.y);
  };
  const up = (event: PointerEvent) => {
    pointers.delete(event.pointerId);
    // Depois de uma pinça, o dedo que sobra não arrasta a partir de onde começou.
    origin = null;
    dragging = pointers.size === 1;
    spread = gap();
  };
  const scroll = (event: WheelEvent) => {
    event.preventDefault();
    const now = event.timeStamp;
    if (now - wheelAt < wheelPauseMs) return;
    wheel += event.deltaMode === 1 ? event.deltaY * 40 : event.deltaY;
    if (Math.abs(wheel) < wheelStep) return;
    zoom(wheel < 0 ? 1 : -1);
    wheel = 0;
    wheelAt = now;
  };
  element.addEventListener("pointerdown", down);
  element.addEventListener("pointermove", move);
  element.addEventListener("pointerup", up);
  element.addEventListener("pointercancel", up);
  element.addEventListener("wheel", scroll, { passive: false });
  return () => {
    element.removeEventListener("pointerdown", down);
    element.removeEventListener("pointermove", move);
    element.removeEventListener("pointerup", up);
    element.removeEventListener("pointercancel", up);
    element.removeEventListener("wheel", scroll);
  };
}
