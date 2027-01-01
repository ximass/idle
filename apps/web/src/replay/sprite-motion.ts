import { attackLeadMs, attackRecoveryMs } from "./choreography";

// Ordem e duração dos quadros nas tags idle, walk e attack da folha original do lobo (Aseprite).
const walkDurations = [85, 75, 90, 80, 85, 75, 90, 80];
const attackDurations = [110, 190, 120, 82, 90, 128, 140];
const walkDuration = walkDurations.reduce((sum, duration) => sum + duration, 0);

function frameAt(offset: number, durations: readonly number[], first: number): number {
  for (const [index, duration] of durations.entries()) {
    if (offset < duration) return first + index;
    offset -= duration;
  }
  return 0;
}

export function spriteMotionFrame(walkMs: number | null, attackAge: number | null): number {
  if (attackAge !== null && attackAge >= -attackLeadMs && attackAge < attackRecoveryMs) {
    return frameAt(attackAge + attackLeadMs, attackDurations, 1 + walkDurations.length);
  }
  return walkMs === null ? 0 : frameAt(walkMs % walkDuration, walkDurations, 1);
}
