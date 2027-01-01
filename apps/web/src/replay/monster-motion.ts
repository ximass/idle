import type { ReplayCast } from "@medieval-rpg/contracts";
import frames from "../assets/combat/creatures-v2/motion/frames.json";
import { projectileLeadMs } from "./hero-motion";
import { spriteMotionFrame } from "./sprite-motion";

const files = import.meta.glob<string>("../assets/combat/creatures-v2/motion/*.png", { eager: true, import: "default" });
export const monsterSheets = Object.entries(frames).map(([id, size]) => {
  const url = files[`../assets/combat/creatures-v2/motion/${id}.png`];
  if (!url) throw new Error(`Folha de movimento ausente para ${id}`);
  return { id, size, url };
});

// Costas: repouso (0) e caminhada (1–8), sempre com a mesma âncora e dimensões da frente.
const backFiles = import.meta.glob<string>("../assets/combat/creatures-v2/motion-back/*.png", { eager: true, import: "default" });
export const monsterBackSheets = monsterSheets.map(({ id, size }) => {
  const url = backFiles[`../assets/combat/creatures-v2/motion-back/${id}.png`];
  if (!url) throw new Error(`Folha de costas ausente para ${id}`);
  return { key: `back/${id}`, size, url };
});

// Os quadros 0–15 seguem os tempos da folha original do lobo. O contato
// simultâneo tem precedência sobre a reação; a queda usa defeatPose.
export function monsterFrame(walkMs: number | null, attackAge: number | null, hitAge: number,
  stage: ReplayCast["stage"] | undefined, castAge: number, ranged = false): number {
  const age = attackAge === null ? null : attackAge + (ranged ? projectileLeadMs : 0);
  if (age !== null && age >= 0 && age < 82) return 12;
  if (hitAge < 210) return hitAge < 65 ? 16 : hitAge < 135 ? 17 : 18;
  if (attackAge === null) {
    if (stage === "start") return castAge < 110 ? 9 : 10;
    if (stage === "complete" && castAge < 300) return spriteMotionFrame(null, castAge);
  }
  return spriteMotionFrame(walkMs, age);
}
