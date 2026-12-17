import { ref } from "vue";

/** Aviso curto sobre o palco, compartilhado pelo HUD e pelo shell: reinício, resgate de missão e falhas. */
export interface HudNotice {
  readonly text: string;
  readonly tone: "ok" | "error";
}

export const hudNotice = ref<HudNotice | null>(null);
let timer: ReturnType<typeof setTimeout> | undefined;

export function showNotice(text: string, tone: HudNotice["tone"] = "ok"): void {
  clearTimeout(timer);
  hudNotice.value = { text, tone };
  timer = setTimeout(() => { hudNotice.value = null; }, tone === "error" ? 10_000 : 7_000);
}

export function clearNotice(): void {
  clearTimeout(timer);
  hudNotice.value = null;
}
