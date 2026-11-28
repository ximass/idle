import { onMounted, onUnmounted, ref } from "vue";

/** Relógio local para estimar o progresso entre sincronizações; não decide nenhum resultado. */
export function useNow(intervalMs = 30_000) {
  const now = ref(Date.now());
  let timer: ReturnType<typeof setInterval> | undefined;
  onMounted(() => {
    timer = setInterval(() => {
      now.value = Date.now();
    }, intervalMs);
  });
  onUnmounted(() => clearInterval(timer));
  return now;
}
