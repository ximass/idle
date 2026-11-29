import { ref, watch } from "vue";

const key = "medieval-rpg.replay-simplified";

export function useSimplifiedCombat() {
  const simplified = ref(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  try {
    const saved = localStorage.getItem(key);
    if (saved !== null) simplified.value = saved === "1";
  } catch { /* Preferência apenas desta visita. */ }
  watch(simplified, (value) => {
    try { localStorage.setItem(key, value ? "1" : "0"); } catch { /* Armazenamento indisponível. */ }
  });
  return simplified;
}
