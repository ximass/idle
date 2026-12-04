import type { PaladinEquipmentPose } from "../content/character-sprite";
import { attackLeadMs, attackRecoveryMs } from "./choreography";

export const paladinFrame = { width: 120, height: 64, anchorX: 47 };
export const wolfFrame = { width: 80, height: 45 };

// Ordem e duração dos quadros nas tags idle, walk e attack dos dois arquivos Aseprite.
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

// Mão da arma, mão secundária, botas distante e próxima, rotação da arma em graus.
const paladinAnchors = [
  [[68, 28], [41, 36], [29, 54], [59, 52], 0],
  [[68, 28], [41, 36], [29, 54], [59, 52], 0],
  [[68, 30], [41, 37], [31, 54], [57, 52], 7],
  [[69, 26], [42, 35], [33, 54], [57, 52], 6],
  [[69, 26], [42, 35], [34, 54], [56, 52], -3],
  [[68, 26], [41, 36], [31, 54], [57, 52], -11],
  [[67, 29], [40, 37], [28, 54], [58, 52], -8],
  [[68, 29], [41, 36], [27, 54], [61, 52], 7],
  [[68, 27], [41, 35], [26, 54], [62, 52], 5],
  [[66, 24], [39, 37], [25, 54], [55, 52], -25],
  [[60, 15], [38, 36], [24, 54], [54, 52], -85],
  [[61, 12], [41, 34], [27, 54], [60, 52], 25],
  [[75, 29], [48, 37], [33, 54], [69, 52], 67],
  [[71, 36], [47, 39], [33, 54], [68, 52], 106],
  [[69, 34], [44, 38], [30, 54], [64, 52], 59],
  [[68, 30], [42, 36], [29, 54], [61, 52], 15],
] as const;

// Origem do corpo estático no quadro de repouso e deslocamento do tronco em cada quadro, medidos por casamento
// da cabeça e do peito de `paladin.png` com a folha. As camadas de cabeça e peito acompanham o tronco.
const paladinBodyOrigin = [29, 8] as const;
const paladinTorsoOffsets = [
  [0, 0], [0, 0], [0, 1], [1, -1], [1, -1], [0, 0], [-1, 1], [0, 0],
  [0, -1], [-2, 1], [-3, 0], [0, -2], [7, 1], [6, 3], [3, 2], [1, 0],
] as const;

export function paladinEquipmentPose(frame: number): PaladinEquipmentPose {
  const index = paladinAnchors[frame] === undefined ? 0 : frame;
  const [hand, offHand, farFoot, nearFoot, weaponAngle] = paladinAnchors[index] ?? paladinAnchors[0];
  const [dx, dy] = paladinTorsoOffsets[index] ?? [0, 0];
  const torso = [paladinBodyOrigin[0] + dx, paladinBodyOrigin[1] + dy] as const;
  return { hand, offHand, farFoot, nearFoot, weaponAngle, frame: index, armor: { head: torso, chest: torso } };
}
