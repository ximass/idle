import type { BattlefieldId } from "./sprites";

export const battleWidth = 512;
export const battleHeight = 288;

type Edge = readonly [x: number, y: number, width: number, height: number];
type Mood = {
  readonly light: string;
  readonly shade: string;
  readonly mote: number;
  readonly leaf: number;
  readonly mist: boolean;
  readonly edges: readonly Edge[];
};

/** Coordenadas relativas aos PNGs de 512 × 288. Não posicionar recortes acima dos pés dos atores. */
export const battlefieldMoods = {
  fields: { light: "#fff1aa", shade: "#243e21", mote: 0xeade92, leaf: 0xa5a74f, mist: false,
    edges: [[0, 243, 107, 45], [413, 224, 99, 64]] },
  "fang-den": { light: "#bcd7ce", shade: "#18283a", mote: 0xb6d8c6, leaf: 0x789d92, mist: true,
    edges: [[0, 243, 107, 45], [413, 224, 99, 64]] },
  "eldoria-outskirts": { light: "#e7efae", shade: "#182e27", mote: 0xdde7aa, leaf: 0xa6b56a, mist: false, edges: [[0, 224, 90, 64], [432, 224, 80, 64]] },
  "whispering-thicket": { light: "#d5e290", shade: "#1b291d", mote: 0xcbd587, leaf: 0x8db369, mist: false,
    edges: [[0, 234, 95, 54], [419, 231, 93, 57]] },
  "mist-hollow": { light: "#a0bdd1", shade: "#142637", mote: 0xa8ced2, leaf: 0x8db5c1, mist: true, edges: [] },
  "hollow-oak-clearing": { light: "#efc180", shade: "#19291d", mote: 0xffda82, leaf: 0x97b26f, mist: false,
    edges: [[0, 244, 75, 44], [434, 239, 78, 49]] },
} as const satisfies Record<BattlefieldId, Mood>;

const tau = Math.PI * 2;
const loopMs = 48_000;
const wrap = (value: number, extent: number) => ((value % extent) + extent) % extent;
const fraction = (index: number, salt: number) => wrap(index * 73 + salt * 37 + index * salt * 19, 101) / 101;

/** Tempo exclusivamente visual. O seek no replay produz o mesmo ambiente para o mesmo instante. */
export function windAt(elapsedMs: number): number {
  const phase = wrap(elapsedMs, loopMs) / loopMs * tau;
  return Math.sin(phase * 3) * 0.66 + Math.sin(phase * 7 + 0.8) * 0.34;
}

export function moteAt(index: number, elapsedMs: number, near: boolean, mist: boolean) {
  const cycles = 2 + Math.floor(fraction(index, 1) * 4);
  const life = wrap(elapsedMs / loopMs * cycles + fraction(index, 2), 1);
  const span = near ? 104 : battleWidth;
  const left = near && index % 2 ? battleWidth - span : 0;
  const sway = Math.sin(life * tau + index * 1.7);
  const localX = wrap(fraction(index, 3) * span + life * (near ? 48 : 69) + sway * 6, span);
  const x = left + localX;
  const ground = near ? 248 + fraction(index, 4) * 45 : 31 + fraction(index, 4) * 146;
  return {
    x: Math.round(x),
    y: Math.round(ground + sway * (near ? 8 : 5) - life * (mist ? 26 : 12)),
    alpha: Math.sin(life * Math.PI) ** 2 * (near ? 0.66 : 0.46) * Math.min(1, localX / 11, (span - localX) / 11),
    size: near ? 2 + index % 2 : 1 + Number(index % 5 === 0),
    tilt: sway > 0 ? 1 : -1,
  };
}
