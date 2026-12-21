import { computed, onBeforeUnmount, onMounted, ref } from "vue";

/** Budget the whole usable panel (not its current, content-dependent height). */
export function useLedgerCapacity() {
  const width = ref(320);
  const height = ref(480);
  let observer: ResizeObserver | undefined;
  function measure() {
    const panel = document.querySelector<HTMLElement>("[data-panel-scroll]");
    const layer = panel?.closest<HTMLElement>(".panel-layer");
    if (!panel || !layer) return;
    const px = (value: string) => Number.parseFloat(value) || 0;
    const box = getComputedStyle(layer);
    const inner = getComputedStyle(panel);
    width.value = panel.clientWidth - px(inner.paddingLeft) - px(inner.paddingRight);
    height.value = layer.clientHeight - px(box.paddingTop) - px(box.paddingBottom)
      - (panel.previousElementSibling?.getBoundingClientRect().height ?? 56)
      - px(inner.paddingTop) - px(inner.paddingBottom);
  }
  onMounted(() => {
    measure();
    observer = new ResizeObserver(measure);
    for (const selector of [".panel-layer", "[data-panel-scroll]"]) {
      const el = document.querySelector(selector);
      if (el) observer.observe(el);
    }
    window.addEventListener("resize", measure);
  });
  onBeforeUnmount(() => { observer?.disconnect(); window.removeEventListener("resize", measure); });
  const bagSize = computed(() => {
    const columns = Math.max(1, Math.floor((Math.min(width.value, 1024) + 8) / (width.value < 740 ? 92 : 112)));
    const reserve = width.value < 420 ? 202 : width.value < 740 ? 173 : 183;
    return Math.min(24, columns * Math.max(1, Math.floor((height.value - reserve) / 101)));
  });
  const cardSize = computed(() => width.value >= 1030 ? 2 : 1);
  return { bagSize, cardSize, width, height };
}
