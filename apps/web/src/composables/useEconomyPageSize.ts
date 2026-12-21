import { computed, onMounted, onBeforeUnmount, ref } from "vue";

/** Rows in a dialog compete with its title, summary and confirmation, not just the viewport width. */
export function useEconomyPageSize(small: number, medium: number, large: number) {
  const available = ref({ width: window.innerWidth, height: window.innerHeight });
  function measure() {
    const viewport = window.visualViewport;
    available.value = { width: viewport?.width ?? window.innerWidth, height: viewport?.height ?? window.innerHeight };
  }
  onMounted(() => {
    measure();
    window.addEventListener("resize", measure);
    window.visualViewport?.addEventListener("resize", measure);
  });
  onBeforeUnmount(() => {
    window.removeEventListener("resize", measure);
    window.visualViewport?.removeEventListener("resize", measure);
  });
  return computed(() => available.value.width < 620 || available.value.height < 550 ? small
    : available.value.height < 760 ? medium : large);
}
